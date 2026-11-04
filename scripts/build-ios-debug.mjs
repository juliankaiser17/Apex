#!/usr/bin/env node
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

console.log('====================================================');
console.log('   APEX iOS DEBUG BUILD SCRIPT');
console.log('====================================================\n');

const projectRoot = process.cwd();
const iosDir = path.resolve(projectRoot, 'ios');
const appDir = path.resolve(iosDir, 'App');

// 1. Verify iOS project exists; scaffold it if this is a fresh checkout.
if (!fs.existsSync(path.resolve(appDir, 'App.xcodeproj'))) {
  console.log('ℹ️  No ios/App/App.xcodeproj found — scaffolding the iOS platform (npx cap add ios)...');
  try {
    execSync('npx cap add ios', { stdio: 'inherit', cwd: projectRoot });
  } catch (err) {
    console.error('❌ Failed to add the iOS platform via Capacitor.');
    process.exit(1);
  }
}

// 2. Build web client & run bundle hygiene checks (same as the Android script)
console.log('\n📦 Step 1: Building production web bundle (VITE_ENABLE_ADMIN=false)...');
try {
  const buildEnv = { ...process.env, VITE_ENABLE_ADMIN: 'false' };
  execSync('npm run build', { stdio: 'inherit', cwd: projectRoot, env: buildEnv });
} catch (err) {
  console.error('❌ Web client production build failed.');
  process.exit(1);
}

// 3. Sync to Capacitor
console.log('\n🔄 Step 2: Syncing web bundle to iOS native platform (npx cap sync ios)...');
try {
  execSync('npx cap sync ios', { stdio: 'inherit', cwd: projectRoot });
} catch (err) {
  console.error('❌ Capacitor sync failed.');
  process.exit(1);
}

// 3b. Run client bundle hygiene auditor
console.log('\n🛡️ Step 2b: Auditing client bundle hygiene (scripts/check-client-bundle.mjs)...');
try {
  execSync('node scripts/check-client-bundle.mjs', { stdio: 'inherit', cwd: projectRoot });
} catch (err) {
  console.error('❌ Client bundle security audit failed.');
  process.exit(1);
}

// 4. Resolve signing team + destination
const teamId = process.env.APEX_IOS_TEAM_ID;
const destination = process.env.APEX_IOS_DESTINATION || 'generic/platform=iOS Simulator';

if (teamId) {
  console.log(`\n🔑 Signing with Apple Developer Team ID: ${teamId}`);
} else {
  console.log('\n⚠️  APEX_IOS_TEAM_ID not set — Xcode will try to resolve a team automatically.');
  console.log('   Set it to your (or a free personal) Apple Developer Team ID to avoid prompts, e.g.:');
  console.log('   APEX_IOS_TEAM_ID=ABCDE12345 npm run build:ios');
}

// 5. Build (Debug, unsigned-for-simulator or auto-signed for a device/export)
console.log(`\n🔨 Step 3: Building the App scheme for "${destination}"...`);
try {
  const teamArgs = teamId ? ['DEVELOPMENT_TEAM=' + teamId, 'CODE_SIGN_STYLE=Automatic'] : [];
  const args = [
    'xcodebuild',
    '-scheme', 'App',
    '-configuration', 'Debug',
    '-destination', `'${destination}'`,
    '-derivedDataPath', 'build',
    '-allowProvisioningUpdates',
    ...teamArgs,
    'build',
  ];
  execSync(args.join(' '), { stdio: 'inherit', cwd: appDir });
  console.log('✅ Build succeeded. Find the .app under ios/App/build/Build/Products/.');
} catch (err) {
  console.error('❌ xcodebuild failed:', err.message);
  process.exit(1);
}

console.log('\n====================================================');
console.log('🎉 iOS DEBUG BUILD COMPLETED SUCCESSFULLY');
console.log('====================================================');
console.log('\nTo install on a connected physical device:');
console.log('  xcrun devicectl list devices');
console.log('  xcrun devicectl device install app --device <DEVICE_ID> ios/App/build/Build/Products/Debug-iphoneos/App.app');
console.log('  xcrun devicectl device process launch --device <DEVICE_ID> org.juliankaiser.apex');
console.log('\nNote: a free (non-paid) Apple ID can sideload to a device you own for ~7 days.');
console.log('For TestFlight / App Store distribution, an active Apple Developer Program');
console.log('membership is required, with its own archive + export signing config.\n');
