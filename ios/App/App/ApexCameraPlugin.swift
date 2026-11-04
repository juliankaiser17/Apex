import Foundation
import AVFoundation
import UIKit
import Capacitor

/// Native iOS counterpart of android/.../ApexCameraPlugin.java.
/// Provides a live camera preview placed behind the WebView plus focus/exposure/zoom/torch
/// control and a frame-capture call, matching the JS-facing contract in useNativeCamera.ts
/// (startCamera, stopCamera, setFocus, setExposure, setZoom, toggleTorch, switchCamera,
/// captureFrame). Without this file the "ApexCamera" plugin has no iOS implementation at
/// all, so every call from the scanner UI fails — that's why the scanner didn't work on iOS.
@objc(ApexCameraPlugin)
public class ApexCameraPlugin: CAPPlugin, CAPBridgedPlugin, AVCapturePhotoCaptureDelegate {
    public let identifier = "ApexCameraPlugin"
    public let jsName = "ApexCamera"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startCamera", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopCamera", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setFocus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setExposure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setZoom", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "toggleTorch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "switchCamera", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "captureFrame", returnType: CAPPluginReturnPromise)
    ]

    private let session = AVCaptureSession()
    private let sessionQueue = DispatchQueue(label: "apex.camera.session")
    private var previewLayer: AVCaptureVideoPreviewLayer?
    private var previewContainer: UIView?
    private var photoOutput = AVCapturePhotoOutput()
    private var currentDevice: AVCaptureDevice?
    private var currentInput: AVCaptureDeviceInput?
    private var isFrontFacing = false
    private var isCameraActive = false
    private var pendingCaptureCall: CAPPluginCall?

    // MARK: - startCamera

    @objc func startCamera(_ call: CAPPluginCall) {
        let status = AVCaptureDevice.authorizationStatus(for: .video)
        switch status {
        case .authorized:
            executeStartCamera(call)
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
                DispatchQueue.main.async {
                    if granted {
                        self?.executeStartCamera(call)
                    } else {
                        call.reject("Camera permission denied")
                    }
                }
            }
        default:
            call.reject("Camera permission denied")
        }
    }

    private func executeStartCamera(_ call: CAPPluginCall) {
        let facing = call.getString("facing", "environment")
        isFrontFacing = facing.lowercased() == "user"

        DispatchQueue.main.async { [weak self] in
            guard let self = self, let bridge = self.bridge, let webView = bridge.webView else {
                call.reject("Capacitor WebView not available")
                return
            }
            guard let parent = webView.superview else {
                call.reject("WebView parent container not available")
                return
            }

            let container = self.previewContainer ?? UIView(frame: parent.bounds)
            container.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            container.backgroundColor = .clear
            if container.superview != nil {
                container.removeFromSuperview()
            }
            parent.insertSubview(container, at: 0)
            self.previewContainer = container

            webView.isOpaque = false
            webView.backgroundColor = .clear
            webView.scrollView.backgroundColor = .clear
            parent.backgroundColor = .clear

            self.bindCamera(call: call, container: container)
        }
    }

    private func bindCamera(call: CAPPluginCall, container: UIView) {
        sessionQueue.async { [weak self] in
            guard let self = self else { return }
            self.session.beginConfiguration()
            self.session.sessionPreset = .photo

            // Remove previous input/output before rebinding (e.g. on switchCamera).
            if let existingInput = self.currentInput {
                self.session.removeInput(existingInput)
            }
            if self.session.outputs.contains(self.photoOutput) {
                self.session.removeOutput(self.photoOutput)
            }

            let position: AVCaptureDevice.Position = self.isFrontFacing ? .front : .back
            guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position) else {
                self.session.commitConfiguration()
                DispatchQueue.main.async { call.reject("No camera device available") }
                return
            }

            do {
                let input = try AVCaptureDeviceInput(device: device)
                guard self.session.canAddInput(input) else {
                    self.session.commitConfiguration()
                    DispatchQueue.main.async { call.reject("Unable to add camera input") }
                    return
                }
                self.session.addInput(input)
                self.currentInput = input
                self.currentDevice = device

                if self.session.canAddOutput(self.photoOutput) {
                    self.session.addOutput(self.photoOutput)
                }

                self.session.commitConfiguration()

                if !self.session.isRunning {
                    self.session.startRunning()
                }
                self.isCameraActive = true

                DispatchQueue.main.async {
                    let layer = self.previewLayer ?? AVCaptureVideoPreviewLayer(session: self.session)
                    layer.session = self.session
                    layer.videoGravity = .resizeAspectFill
                    layer.frame = container.bounds
                    if layer.superlayer == nil {
                        container.layer.addSublayer(layer)
                    }
                    self.previewLayer = layer

                    var minZoom: CGFloat = 1.0
                    var maxZoom: CGFloat = device.activeFormat.videoMaxZoomFactor
                    maxZoom = min(maxZoom, 8.0)

                    var result = JSObject()
                    result["active"] = true
                    result["facing"] = self.isFrontFacing ? "user" : "environment"
                    result["hasFlashUnit"] = device.hasTorch
                    result["exposureSupported"] = device.isExposureModeSupported(.custom)
                    result["minExposure"] = Double(device.minExposureTargetBias)
                    result["maxExposure"] = Double(device.maxExposureTargetBias)
                    result["exposureStep"] = 0.1
                    result["minZoom"] = Double(minZoom)
                    result["maxZoom"] = Double(maxZoom)
                    call.resolve(result)
                }
            } catch {
                self.session.commitConfiguration()
                DispatchQueue.main.async { call.reject("Failed to initialize camera: \(error.localizedDescription)") }
            }
        }
    }

    // MARK: - stopCamera

    @objc func stopCamera(_ call: CAPPluginCall) {
        sessionQueue.async { [weak self] in
            guard let self = self else { return }
            if self.session.isRunning {
                self.session.stopRunning()
            }
            self.isCameraActive = false

            DispatchQueue.main.async {
                self.previewLayer?.removeFromSuperlayer()
                self.previewContainer?.removeFromSuperview()
                if let bridge = self.bridge, let webView = bridge.webView {
                    webView.isOpaque = true
                    webView.backgroundColor = UIColor(red: 0x08/255.0, green: 0x08/255.0, blue: 0x08/255.0, alpha: 1.0)
                    webView.scrollView.backgroundColor = webView.backgroundColor
                }
                call.resolve()
            }
        }
    }

    // MARK: - setFocus

    @objc func setFocus(_ call: CAPPluginCall) {
        guard isCameraActive, let device = currentDevice, let layer = previewLayer else {
            call.reject("Camera not active")
            return
        }

        let normX = call.getDouble("normX")
        let normY = call.getDouble("normY")
        let x = call.getDouble("x")
        let y = call.getDouble("y")

        var point: CGPoint
        if let normX = normX, let normY = normY {
            point = CGPoint(x: normX, y: normY)
        } else if let x = x, let y = y {
            point = layer.captureDevicePointConverted(fromLayerPoint: CGPoint(x: x, y: y))
        } else {
            call.reject("Coordinates required")
            return
        }

        sessionQueue.async {
            do {
                try device.lockForConfiguration()
                if device.isFocusPointOfInterestSupported {
                    device.focusPointOfInterest = point
                    device.focusMode = .autoFocus
                }
                if device.isExposurePointOfInterestSupported {
                    device.exposurePointOfInterest = point
                    device.exposureMode = .autoExpose
                }
                device.unlockForConfiguration()
                DispatchQueue.main.async {
                    var ret = JSObject()
                    ret["success"] = true
                    ret["isFocusSuccessful"] = true
                    call.resolve(ret)
                }
            } catch {
                DispatchQueue.main.async {
                    var ret = JSObject()
                    ret["success"] = false
                    ret["error"] = error.localizedDescription
                    call.resolve(ret)
                }
            }
        }
    }

    // MARK: - setExposure

    @objc func setExposure(_ call: CAPPluginCall) {
        guard isCameraActive, let device = currentDevice else {
            call.reject("Camera not active")
            return
        }
        let ev = Float(call.getDouble("ev", 0.0))

        sessionQueue.async {
            do {
                try device.lockForConfiguration()
                let clamped = max(device.minExposureTargetBias, min(device.maxExposureTargetBias, ev))
                device.setExposureTargetBias(clamped, completionHandler: nil)
                device.unlockForConfiguration()
                DispatchQueue.main.async {
                    var ret = JSObject()
                    ret["supported"] = true
                    ret["ev"] = Double(clamped)
                    call.resolve(ret)
                }
            } catch {
                DispatchQueue.main.async { call.reject("Failed to set exposure: \(error.localizedDescription)") }
            }
        }
    }

    // MARK: - setZoom

    @objc func setZoom(_ call: CAPPluginCall) {
        guard isCameraActive, let device = currentDevice else {
            call.reject("Camera not active")
            return
        }
        let ratio = CGFloat(call.getDouble("ratio", 1.0))

        sessionQueue.async {
            do {
                try device.lockForConfiguration()
                let clamped = max(1.0, min(device.activeFormat.videoMaxZoomFactor, ratio))
                device.videoZoomFactor = clamped
                device.unlockForConfiguration()
                DispatchQueue.main.async { call.resolve() }
            } catch {
                DispatchQueue.main.async { call.reject("Failed to set zoom: \(error.localizedDescription)") }
            }
        }
    }

    // MARK: - toggleTorch

    @objc func toggleTorch(_ call: CAPPluginCall) {
        guard isCameraActive, let device = currentDevice else {
            call.reject("Camera not active")
            return
        }
        let on = call.getBool("on", false)

        sessionQueue.async {
            guard device.hasTorch else {
                DispatchQueue.main.async {
                    var ret = JSObject()
                    ret["torchOn"] = false
                    call.resolve(ret)
                }
                return
            }
            do {
                try device.lockForConfiguration()
                device.torchMode = on ? .on : .off
                device.unlockForConfiguration()
                DispatchQueue.main.async {
                    var ret = JSObject()
                    ret["torchOn"] = on
                    call.resolve(ret)
                }
            } catch {
                DispatchQueue.main.async { call.reject("Failed to toggle torch: \(error.localizedDescription)") }
            }
        }
    }

    // MARK: - switchCamera

    @objc func switchCamera(_ call: CAPPluginCall) {
        isFrontFacing = !isFrontFacing
        guard let container = previewContainer else {
            call.reject("Camera not active")
            return
        }
        bindCamera(call: call, container: container)
    }

    // MARK: - captureFrame

    @objc func captureFrame(_ call: CAPPluginCall) {
        guard isCameraActive else {
            call.reject("ImageCapture not active")
            return
        }
        pendingCaptureCall = call
        let settings = AVCapturePhotoSettings()
        settings.flashMode = .off
        sessionQueue.async { [weak self] in
            self?.photoOutput.capturePhoto(with: settings, delegate: self!)
        }
    }

    public func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        guard let call = pendingCaptureCall else { return }
        pendingCaptureCall = nil

        if let error = error {
            DispatchQueue.main.async { call.reject("Capture failed: \(error.localizedDescription)") }
            return
        }

        guard let data = photo.fileDataRepresentation(), var image = UIImage(data: data) else {
            DispatchQueue.main.async { call.reject("Capture processing failed: no image data") }
            return
        }

        if isFrontFacing, let cgImage = image.cgImage {
            image = UIImage(cgImage: cgImage, scale: image.scale, orientation: .leftMirrored)
        }

        let maxDim: CGFloat = 1280
        let size = image.size
        if size.width > maxDim || size.height > maxDim {
            let scale = min(maxDim / size.width, maxDim / size.height)
            let targetSize = CGSize(width: size.width * scale, height: size.height * scale)
            let renderer = UIGraphicsImageRenderer(size: targetSize)
            image = renderer.image { _ in image.draw(in: CGRect(origin: .zero, size: targetSize)) }
        }

        guard let jpegData = image.jpegData(compressionQuality: 0.85) else {
            DispatchQueue.main.async { call.reject("Capture processing failed: JPEG encode error") }
            return
        }

        let dataUrl = "data:image/jpeg;base64,\(jpegData.base64EncodedString())"
        DispatchQueue.main.async {
            var ret = JSObject()
            ret["photoDataUrl"] = dataUrl
            ret["width"] = Double(image.size.width)
            ret["height"] = Double(image.size.height)
            ret["byteLength"] = dataUrl.count
            ret["mimeType"] = "image/jpeg"
            call.resolve(ret)
        }
    }
}
