# Recognition phase 1: photo candidates for the owner's OK (nothing downloaded)

> 2026-11-27. Built from Wikimedia Commons **metadata only** (search and imageinfo API, read through the web tools). No
> image or thumbnail was fetched. Titles, descriptions and EXIF were read; **no photo has been looked at yet**, so every
> label below is provisional until it is checked by eye after download (`checked_by_eye` in the labels).
> Licences accepted: CC0, Public domain, CC BY, CC BY-SA (any version). BY and BY-SA need attribution (author, licence,
> link) wherever a photo is shown; the photos are only used for testing and are not committed or published.

## What the OK covers
1. Download the files below (113: 84 car photos and 29 open-set) as 1024–1600 px copies into `Downloads/apex-recognition-2026-11-27/`, outside the
   repo; nothing in that folder is executed. Only labels, sources and hashes are committed.
2. Check each photo by eye; fix or drop wrong labels; write `scripts/scan-verify/labels-v2-2026-11-27.json`.
3. Run `scripts/scan-verify/bench/prepare-dataset.mjs` (offline): exact and near-duplicate check (dHash) against each other
   and the existing 41, then the **vehicle-identity split with seed 20261127**: about two thirds dev, one third held-out,
   the existing 41 kept in dev. The candidate lists are one pool; the tool decides the sets, not this document.

**Expected size after the OK:** 41 + 113 = 154 photos; dev about 116 (the 41 plus about two thirds of the new ones), held-out
about 38. A held-out set of 38 gives intervals of about ±15 points; more photos (especially the owner's own street photos) would narrow them.

## Gaps Commons could not fill (owner photos would help most here)
Night, far / partly blocked and modified photos are rare on Commons with a free licence. Not found:
- **Night:** VW Polo Mk6, Honda CR-V, Ram 1500, Toyota HiAce, GR Supra, 911 GT3 (992), Tesla Model Y, VW Passat B8,
  Toyota Tundra, Lotus Emira, Ferrari 812, Mercedes EQS, Renault Master.
- **Far / partly blocked:** Škoda Octavia IV, Nissan Qashqai, Nissan Navara, LEVC TX, Corvette C8, McLaren 720S, Pagani Huayra,
  Nissan Leaf, Fiat 500, Subaru Outback, Mitsubishi L200, Lamborghini Urus, Volvo Amazon, Daihatsu Hijet.
- **Modified:** Jeep Wrangler JL, Toyota Tacoma, Subaru WRX STI, Civic Type R FK8, classic Mini, Mahindra Thar, Ford Bronco,
  Lancia Stratos.
- **No acceptable file at all:** Maruti Suzuki Swift (3rd gen), Mahindra Scorpio-N, Ford Transit Mk4 (2013+), a car behind a
  fence or hedge.

Covered so far: 3 night (Seltos, Mustang 1965, Tesla Model 3, plus F-150 and Huracán with late EXIF times, to be checked), 0
far / blocked, 6 modified (GT-R, Aventador Liberty Walk, VW T6, GR Yaris rally, Datsun 240Z rally, Bolide camouflage).
**The plan's minimums (15 night, 10 far / blocked, 10 modified) are not met from Commons.** Options: the owner's own street
photos (best: real conditions, own licence), and the offline variants (darkened, blurred, lower resolution, cropped),
which are reported separately and never counted as real night photos.

## A. Car photos (pool for dev and held-out): 84

| # | Car (provisional label) | Category · region | Commons file | Licence | Author | Notes to check after download |
|---|---|---|---|---|---|---|
| 1 | Toyota Corolla E210 hatchback | everyday · JDM | 2023_Toyota_Corolla_Hybrid_(E210)_hatchback_IMG_9877.jpg | CC BY-SA 4.0 | Alexander-93 | angle |
| 2 | Honda Civic 11th gen | everyday · JDM | 2022_Honda_Civic_Touring_in_Lunar_Silver_Metallic,_Front_Left,_05-10-2022.jpg | CC BY-SA 4.0 | Elise240SX | |
| 3 | VW Golf Mk8 | everyday · EU | 2020_Volkswagen_Golf_Style_1.5_Front.jpg | CC BY-SA 4.0 | Vauxford | |
| 4 | Renault Clio V | everyday · EU | Renault_Clio_V_1X7A0392.jpg | CC BY-SA 4.0 | Alexander Migl | |
| 5 | Peugeot 208 II (rear) | everyday · EU | Peugeot_208_II_GT_Line_rouge_(arrière).jpg | CC BY-SA 4.0 | Futurhit12 | |
| 6 | Toyota Camry XV70 | everyday · US | Toyota_Camry_(XV70)_IMG_9081.jpg | CC BY-SA 4.0 | Alexander-93 | EU-market car |
| 7 | Hyundai i20 BC3 | everyday · India | Hyundai_i20_(BC3)_IMG_3552.jpg | CC BY-SA 4.0 | Alexander Migl | EU sighting |
| 8 | Toyota RAV4 XA50 | SUV · JDM | Toyota_RAV4_Hybrid_(XA50)_DSC_2709.jpg | CC BY-SA 4.0 | Alexander Migl | |
| 9 | Tata Nexon (1st gen) | SUV · India | 2018_Tata_Nexon_XM.jpg | CC BY-SA 4.0 | Vauxford | |
| 10 | Hyundai Tucson NX4 | SUV · other | Hyundai_Tucson_(NX4)_1X7A0424.jpg | CC BY-SA 4.0 | Alexander Migl | |
| 11 | Kia Sportage NQ5 (rear 3/4) | SUV · other | Kia_Sportage_(NQ5)_in_White,_rear_left.jpg | CC BY-SA 4.0 | Benespit | |
| 12 | Range Rover L460 | SUV · EU | Range_Rover_L460_HSE_Belgravia_Green_Metallic_-_front.jpg | CC BY-SA 4.0 | Ethan Llamas | |
| 13 | Ford F-150 14th gen | pickup · US | 2021_Ford_F-150_SuperCrew,_front_4.28.21.jpg | CC BY-SA 4.0 | Kevauto | EXIF 23:51: night? |
| 14 | Chevrolet Silverado 4th gen (rear) | pickup · US | 2019_Chevrolet_Silverado_LT_Trail_Boss_rear_NYIAS_2019.jpg | CC BY-SA 4.0 | Kevauto | show floor |
| 15 | Toyota Hilux AN120 single cab | pickup · other | Toyota_Hilux_Single_Cab_(Bahrain)_2019.jpg | CC BY-SA 4.0 | Mohammed Hamad | |
| 16 | Isuzu D-Max 3rd gen | pickup · other | Isuzu_D-Max,_GIMS_2019,_Le_Grand-Saconnex_(GIMS1313).jpg | CC BY-SA 4.0 | Matti Blume | generation from date only |
| 17 | Ford Ranger P703 | pickup · other | Ford_Ranger_(T6,_P703)_Wildtrak_IMG_7320.jpg | CC BY-SA 4.0 | Alexander-93 | |
| 18 | Mercedes-Benz Sprinter W907 | commercial · EU | Mercedes-Benz_Sprinter_City_(W907)_-_Macareux_01.jpg | CC BY-SA 4.0 | Kev22 | minibus body |
| 19 | VW Transporter T6, tuned (rear) | commercial · EU | Tuned_Volkswagen_Transporter_(T6)_rear.jpg | CC BY-SA 4.0 | Tokumeigakarinoaoshima | modified |
| 20 | Ram ProMaster | commercial · US | 2014_Ram_1500_ProMaster_Tradesman_SWB_std_roof_front.jpg | CC BY-SA 3.0 | Mr.choppers | |
| 21 | Isuzu Elf / N-Series | commercial · JDM | ISUZU_ELF_N-SERIES_IN_CUIZHU_PARK,_SHENZHEN.jpg | CC BY-SA 4.0 | Dinkun Chen | China-built |
| 22 | Tata Ace | commercial · India | Tata_Ace_Mini_Truck_(1).JPG | CC BY-SA 4.0 | SnapMeUp | loaded |
| 23 | Toyota JPN Taxi (side) | commercial · JDM | Toyota_JPN_Taxi_Tokyo_Musen_black_side_view.jpg | CC BY-SA 4.0 | Misamisamisamisa | taxi: tests the taxi lock |
| 24 | Mazda MX-5 ND | sports · JDM | 2015_Mazda_MX-5_ND_2.0_SKYACTIV-G_160_i-ELOOP_Rubinrot-Metallic_Vorderansicht.jpg | CC BY-SA 4.0 | Kickaffe (Mario von Berg) | |
| 25 | Nissan Fairlady Z RZ34 | sports · JDM | Nissan_FAIRLADY_Z_(Z34)_Version_ST,_2022,_left-front.jpg | CC BY-SA 4.0 | Kazyakuruma | filed as Z34; is 2022 RZ34 |
| 26 | Ford Mustang S650 | sports · US | Ford_Mustang_GT_(S650)_Washington_DC_Metro_Area,_USA.jpg | CC BY 4.0 | OWS Photography | |
| 27 | Porsche 718 Cayman 982 | sports · EU | 2018_Porsche_718_Cayman.jpg | CC BY 4.0 | 多多123 | |
| 28 | BMW M3 G80 | sports · EU | BMW_M3_(G80)_Miami_Metro_Area,_USA.jpg | CC BY 4.0 | OWS Photography | |
| 29 | Lamborghini Huracán EVO | super · EU | Lamborghini_Huracan_EVO_in_Vendome_place_parking.jpg | CC0 | Mathious Ier | dusk inferred from EXIF |
| 30 | Ferrari 296 GTB | super · EU | Ferrari_296_GTB_(51370).jpg | CC BY-SA 4.0 | Calreyn88 | |
| 31 | Audi R8 Type 4S V10 plus | super · EU | Audi_R8_(Type_4S)_V10_plus_at_Geneva_International_Motor_Show_2018_(Ank_Kumar)_01.jpg | CC BY-SA 4.0 | Ank Kumar | coupé or Spyder? |
| 32 | Aston Martin Vantage (2018+) | super · EU | Aston_Martin_Vantage,_Paris_Motor_Show_2018,_Paris_(1Y7A1615).jpg | CC BY-SA 4.0 | Matti Blume | |
| 33 | Nissan GT-R R35, tuned | super · JDM | Tuned_Nissan_GT-R_(CBA-R35)_front.JPG | CC0 | Tokumeigakarinoaoshima | modified; identity already in dev (owner's GT-R photo) |
| 34 | Lamborghini Aventador, Liberty Walk | super · EU | Lamborghini_Aventador_modified_by_Liberty_Walk_Performance.jpg | CC BY-SA 4.0 | MrWalkr | modified (widebody) |
| 35 | Koenigsegg Jesko | hyper · EU | Koenigsegg_Jesko_17.jpg | CC BY-SA 4.0 | Calreyn88 | |
| 36 | McLaren Senna | hyper · EU | McLaren_Senna_16.jpg | CC BY-SA 4.0 | Calreyn88 | same photographer / event as 35: near-duplicate check |
| 37 | Lotus Evija | hyper · EU | Lotus_Evija_(17464).jpg | CC BY-SA 4.0 | Calreyn88 | |
| 38 | Ford Model T | classic · US | Ford_Model_T_1908-1927.jpg | CC BY-SA 4.0 | Stas Kozlovskiy | museum |
| 39 | VW Beetle (1957) | classic · EU | 1957_Volkswagen_Beetle,_export_model,_in_front_of_Porta_Nigra_in_Trier_2023-05-01.jpg | CC BY-SA 4.0 | Palauenc05 | |
| 40 | Citroën 2CV | classic · EU | Citroen_2CV_in_red.jpg | CC BY-SA 4.0 | Frank Schuengel | |
| 41 | Jaguar E-Type Series 1 | classic · EU | Jaguar_E-Type_Series_1_3.8_Litre_1961.jpg | CC BY-SA 4.0 | DeFacto | |
| 42 | Mercedes-Benz 300 SL Gullwing | classic · EU | Mercedes-Benz_W198_300_SL_Gullwing_1X7A0196.jpg | CC BY-SA 4.0 | Alexander Migl | |
| 43 | Ford Mustang 1965, night | classic · US | The_frontview_of_Ford_Mustang_MY1965_at_night.JPG | CC0 | Tokumeigakarinoaoshima | night |
| 44 | Chevrolet Bel Air 1957 | classic · US | 1957_Chevrolet_Bel_Air_-_Cruisin'_for_a_Cure.jpg | CC BY-SA 4.0 | Noah Wulf | |
| 45 | Hindustan Ambassador | classic · India | Hindustan_Ambassador,_City_Palace,_Jaipur,_20191218_0937_9034.jpg | CC BY-SA 4.0 | Jakub Hałun | |
| 46 | Toyota 2000GT (rear) | classic · JDM | 1968_Toyota_2000GT_Rear.jpg | CC BY-SA 4.0 | MrWalkr | |
| 47 | Tesla Model 3, night | EV · US | Blue_Tesla_Model_3_at_night.jpg | CC BY-SA 4.0 | Sonny doe | night |
| 48 | Hyundai Ioniq 5 | EV · other | Hyundai_Ioniq_5_IAA_2021_1X7A0189.jpg | CC BY-SA 4.0 | Alexander Migl | show |
| 49 | Kia EV6 GT | EV · other | Kia_EV6_GT_IMG_8171.jpg | CC BY-SA 4.0 | Alexander-93 | |
| 50 | BYD Atto 3 / Yuan Plus | EV · other | BYD_Atto_3_front-left.jpg | CC BY 4.0 | Hubert Berberich (HubiB) | |
| 51 | Polestar 2 | EV · EU | Polestar_2_003.jpg | CC BY-SA 4.0 | Jengtingchen | |
| 52 | Rivian R1T (rear) | EV · US | Rivian_R1T_on_Sunset_Blvd_rear.jpg | CC BY 2.0 | Chris Yarzab | |
| 53 | Tata Tiago EV | EV · India | 2022_Tata_Tiago_EV_IB_XZ+_Tech_LR_front_view.png | CC BY 3.0 | DriveSpark | possibly a video still |
| 54 | Toyota Yaris XP210 (rear) | everyday · JDM | 2020-2024_Toyota_Yaris_rear.jpg | CC0 | TTTNIS | |
| 55 | Honda Accord 10th gen (rear) | everyday · US | 2018_Honda_Accord_EX_1.5T,_1.31.20.jpg | CC BY-SA 4.0 | Ghostofakina | |
| 56 | Opel Corsa F | everyday · EU | Opel_Corsa_F.jpg | CC0 | ClearHam | |
| 57 | Maruti Suzuki Baleno (2022, rear) | everyday · India | 2022_Maruti_Suzuki_Baleno_Alpha_(India)_rear_view.jpg | CC BY 3.0 | DriveSpark | |
| 58 | Hyundai Creta 2nd gen | SUV · India | 2024_Hyundai_Creta_1.5_MPi_SX(O)_(India)_front_view.png | CC BY 3.0 | CARS WORLD Kannada | possibly a video still |
| 59 | Kia Seltos SP2, night | SUV · India | Kia_Seltos_SP2_PE_Snow_White_Pearl_(23).jpg | CC BY-SA 4.0 | Damian B Oh | night |
| 60 | Dacia Duster II, police livery | SUV · EU | Romanian_Police_Dacia_Duster_II_1_(Front).jpg | CC BY-SA 4.0 | Mihnea Lazăr | livery: tests the livery filter |
| 61 | Toyota Land Cruiser 300 | SUV · JDM | 2021_Toyota_Land_Cruiser_300_3.4_ZX_(Colombia)_front_view_04.png | CC BY 3.0 | Autosdeprimera | |
| 62 | GMC Sierra 5th gen (rear) | pickup · US | 2019_GMC_Sierra_AT4_6.6L_Duramax_rear_NYIAS_2019.jpg | CC BY-SA 4.0 | Kevauto | |
| 63 | Ford Maverick (2022) | pickup · US | 2022_Ford_Maverick_XLT_AWD,_Front_Right,_10-10-2021.jpg | CC BY-SA 4.0 | Elise240SX | |
| 64 | Nissan Frontier D41 | pickup · US | 2022_Nissan_Frontier_SV_4x4_in_Glacier_White,_rear_left,_07-16-2022.jpg | CC0 | Cutlass | |
| 65 | BMW Z4 G29 facelift | sports · EU | BMW_G29_Z4_M40i_(Facelift)_1X7A6946.jpg | CC BY-SA 4.0 | Alexander-93 | |
| 66 | Alpine A110 | sports · EU | 2018_Alpine_A110_Premiere_Edition_Auto_(31415).jpg | CC BY-SA 4.0 | Calreyn88 | |
| 67 | Toyota GR Yaris, rally | sports · JDM | 2024_Toyota_GR_Yaris_Hayakawa.jpg | CC0 | TTTNIS | modified (rally car) |
| 68 | McLaren Artura | super · EU | McLaren_Artura_IMG_0527.jpg | CC BY-SA 4.0 | Alexander-93 | |
| 69 | Koenigsegg Gemera | hyper · EU | 2020_Koenigsegg_Gemera_2.0.jpg | CC BY-SA 4.0 | Liam Walker | |
| 70 | Bugatti Bolide, camouflage | hyper · EU | Vorderansicht_des_Bugatti_Bolide_in_Tarnfarben.jpg | CC BY-SA 4.0 | Santaclaus93 | camouflage wrap |
| 71 | Aston Martin Valhalla | hyper · EU | Aston_Martin_Valhalla_at_Miller_Motorcars,_front_view.jpg | CC BY-SA 3.0 | Mr.choppers | |
| 72 | Fiat Nuova 500 (classic) | classic · EU | Fiat_Nuova_500_10.JPG | CC BY-SA 2.5 | böhringer friedrich | |
| 73 | Datsun 240Z, safari rally | classic · JDM | 1971_Datsun_240Z_East_African_Safari_Rally.jpg | CC0 | TTTNIS | modified (rally) |
| 74 | Chevrolet Corvette C2 | classic · US | 1963_Chevrolet_Corvette_Stingray_(C2)_front.JPG | CC0 | Tokumeigakarinoaoshima | |
| 75 | Morris Minor convertible | classic · EU | 1950_Morris_Minor_Convertible.jpg | CC BY-SA 4.0 | Calreyn88 | |
| 76 | BMW iX (rear) | EV · EU | 2022_BMW_iX_xDrive_40_CRI_12_2021_2747.jpg | CC BY-SA 4.0 | Mariordo (Mario Roberto Durán Ortiz) | |
| 77 | Audi e-tron GT | EV · EU | Audi_e-tron_GT_1X7A0297.jpg | CC BY-SA 4.0 | Alexander Migl | |
| 78 | Lucid Air (rear) | EV · US | Lucid_Air_fresh_off_the_lot_(rear).jpg | CC BY-SA 4.0 | Flying dumplings | |
| 79 | MG ZS EV (rear 3/4) | EV · India | MG_ZS_EV_in_France_(rear_quarter).jpg | CC BY-SA 4.0 | Cannonball walk | EU-market car |
| 80 | Xpeng P7+ | EV · other | XPeng_P7+_001.jpg | CC0 | JustAnotherCarDesigner | P7+ variant of P7 |
| 81 | Ford E-Series ambulance | commercial · US | Ford_E-Series_JAC_Ambulance.jpg | Public domain | Bull-Doser | ambulance body |
| 82 | Iveco Daily (2014) | commercial · EU | 2014_Iveco_Daily_35_S13_MWB_2.3.jpg | CC BY-SA 4.0 | Vauxford | |
| 83 | Mahindra Bolero Pik-Up | commercial · India | Mahindra_Bolero_Pik-Up.jpg | CC BY-SA 4.0 | Oleg Yunakov | |
| 84 | Suzuki Carry DA63T kei truck (rear) | commercial · JDM | 2009-2012_Suzuki_Carry_DA63T_rear.jpg | CC0 | TTTNIS | |

The three searches found 23 of 36, 30 of 40 and 31 of 46 requested identities (84 in all); the rest are listed under Gaps.

## B. Open-set photos: 29

| # | Group | Expected answer | Commons file | Licence | Author | Notes |
|---|---|---|---|---|---|---|
| R01 | rare regional | Lada Niva (VAZ-2121) | Lada_Niva_002.jpg | CC BY-SA 4.0 | Zoerides | generation unconfirmed |
| R02 | rare regional | Trabant 601 | Cream_Trabant_601_S_side_view.jpg | CC BY 4.0 | Renée Kools | |
| R03 | rare regional | Hindustan Contessa | 2001_Hindustan_Ambassador_Contessa_GLX.jpg | CC BY-SA 4.0 | Calreyn88 | |
| R04 | rare regional | Premier Padmini (taxi) | Premier_Padmini_driver_doing_maintenance_on_his_Kaali-Peeli_taxi_Mumbai_India_21Aug2006.jpg | CC BY-SA 4.0 | Everhard van Eimeren | person in frame; taxi |
| R05 | rare regional | Proton Saga (1st gen) | 1992_Proton_Saga_GL.jpg | CC BY-SA 4.0 | Calreyn88 | |
| R06 | rare regional | Perodua Myvi | Perodua_Myvi.jpg | CC BY-SA 4.0 | MjhdNfl | |
| R07 | rare regional | ZAZ-968 Zaporozhets | ZAZ-968.jpg | CC0 | LIght Dim | |
| R08 | rare regional | Tatra 603 | Tatra_603.jpg | CC BY 4.0 | Michal Mañas | |
| R09 | rare regional | Holden Commodore VF (NZ Police) | Commodore_VF_Evoke.jpg | CC BY-SA 4.0 | Smaugboy14 | livery |
| R10 | rare regional | Ford Falcon FG | Ford_Falcon_(FG).jpg | CC BY-SA 4.0 | DestinationFearFan | 1203 px |
| R11 | rare regional | Moskvitch 412 | Moskvitch-412_izh_in_Elektrostal._img_03.jpg | CC BY-SA 4.0 | Dmitry Makeev | |
| R12 | rare regional | Reliant Robin | Reliant_Robin_(1974).jpg | CC BY 2.0 | andreboeni | |
| R13 | rare regional | Aptera | Aptera_Side_View_with_Open_Door.jpg | CC BY-SA 4.0 | ApteraMotorsMedia | press photo |
| R14 | rare regional | Mahindra Major | MahindraMajor.jpg | CC BY 2.0 | Abdulla Al Muhairi | |
| R15 | rare regional | Wartburg 353 | Wartburg_353_in_Osek_Tschechien_15.08.2020-2.jpg | CC BY-SA 4.0 | Fototrommer | |
| N01 | not a car | motorcycle | Boy_riding_a_motorcycle_in_Don_Det.jpg | CC BY-SA 4.0 | Basile Morin | person in frame |
| N02 | not a car | die-cast model | Tiny_Die-cast_Model_Car_of_the_1950s_in_Front_View_-_November_11,_2018.jpg | CC0 | Accurend | |
| N03 | not a car | toy | Yellow_toy_car.jpg | CC0 | Jebulon | |
| N04 | not a car | 3D render | Car_Animation_Clipart_3D_Render.png | CC0 | Kurt Kaiser | |
| N05 | not a car / unknown | car body graffiti | HK_觀塘_Kwun_Tong_駿業街_Tsun_Yip_Street_November_2018_IX2_sidewalk_carpark_car_body_graffiti.jpg | CC BY-SA 4.0 | WHANG CHISAMIE | may be a real painted car: label by eye |
| N06 | not a car | bus | Landskrona_City_bus_1.jpg | CC BY-SA 4.0 | Barcaviktor25 | |
| N07 | not a car | tractor | T-40A_tractor_2016_G1.jpg | Public domain | George Chernilevsky | |
| N08 | not a car | golf cart | Golf_cart_at_a_winery.jpg | CC0 | Jdubphotography | |
| N09 | not a car | auto rickshaw | Auto_rickshaw_in_India.jpg | CC BY-SA 4.0 | Clément Bardot | |
| N10 | not a car | car-shaped cake | Nano_Car_Cake.JPG | CC BY-SA 4.0 | Pradeepraajkumar1981 | |
| O01 | retake | fully covered car | Burqua_car_(3166308457).jpg | CC BY 2.0 | Paul Keller | |
| O03 | retake | one wheel only | Jaguar_E_Type_Oldtimer_Spoke_Rim_(158700093).jpeg | CC BY 3.0 | Markus Spiske | |
| O04 | retake | interior only | Interior_of_a_car_showcasing_the_gear_shift_and_dashboard_controls.jpg | CC BY 2.0 | Shixart1985 | |
| O05 | retake | snow-covered car | Car_covered_in_snow,_2022-01-17.jpg | CC0 | Gregory Karastergios | |

People appear in N01 and R04. They are used for testing only; no face is published.

## C. Knowledge-database sources (licence check only; no data downloaded)
| Source | Licence (read 2026-11-27) | Coverage for Apex | Limits |
|---|---|---|---|
| Wikidata structured data | **CC0** ("released into the public domain under Creative Commons Zero"); no attribution needed | makes, models, aliases and regional names, production years, successor / predecessor links; generation coverage uneven | Query Service: 60 s per query, 5 parallel queries per IP, 60 s processing per minute; a descriptive User-Agent is required; v1 endpoint available through June 2027 |
| NHTSA vPIC API | **no licence stated** on the API page (US government data; the NHTSA web-policy page was not read yet) | US makes, models, model years after 1995; no generations | automated rate control; standalone database downloads offered |
| Wikipedia generation tables | **CC BY-SA 4.0** (and GFDL); changes must stay CC BY-SA, with attribution and a licence notice | generations, facelifts, year ranges | share-alike would apply to the derived table: owner's decision |

Specs (power, top speed, production numbers) are **not** taken from any of these unless a source is cited per value;
unsourced means empty, never invented.
