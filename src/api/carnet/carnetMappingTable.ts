/**
 * CarNET make / model / generation → Apex registry ids (window 9, D57).
 *
 * A row matches when CarNET's make and model (normalised, see carnetMapping.ts) equal the row's, and the first year of
 * CarNET's generation ("2017-", "2009-2015") falls in [from, to]. Matching on years, not on CarNET's generation names,
 * also covers facelifts ("IV (D5)" and "IV (D5) facelift").
 *
 * `ids` is the generation's variants in the registry, base first. One id: CarNET answers with it. Several: the current
 * pipeline picks the variant, or the answer stays at the generation (base record, no trim).
 *
 * Only generations whose registry entries cover the normal car are listed. Examples left out on purpose:
 * - Porsche 911 (991): the registry has only the GT2 RS.
 * - VW Golf GTI / R: the registry has only the plain Golf.
 * - Tesla Model 3 before the 2023 facelift: the registry has only Highland.
 * Anything not listed falls back to the current pipeline. Seeded from the 140 cached CarNET answers (2026-12-06) and
 * the registry as of 2026-12-13; review weekly with the "Wrong car?" query in db/APPLY_carnet_budget.md.
 */
export interface CarnetMapRow {
  make: string;            // normalised make
  models: string[];        // normalised CarNET model names
  from: number;            // first year of CarNET's generation, inclusive
  to: number;
  ids: string[];           // registry canonical ids, base first
}

export const CARNET_MAP: CarnetMapRow[] = [
  { make: 'alpine', models: ['a110'], from: 2017, to: 2025, ids: ['alpine-a110'] },
  { make: 'audi', models: ['a8'], from: 2017, to: 2025, ids: ['audi-a8'] },
  { make: 'bmw', models: ['m4'], from: 2020, to: 2026, ids: ['bmw-m4-m4', 'bmw-m4-csl-g82', 'bmw-m4-csl'] },
  { make: 'bentley', models: ['continental gt'], from: 2017, to: 2019, ids: ['bentley-continental-gt'] },
  { make: 'bentley', models: ['bentayga'], from: 2015, to: 2016, ids: ['bentley-bentayga'] },
  { make: 'bugatti', models: ['chiron'], from: 2016, to: 2016,
    ids: ['bugatti-chiron', 'bugatti-chiron-sport', 'bugatti-chiron-pur-sport', 'bugatti-chiron-super-sport'] },
  { make: 'cadillac', models: ['escalade'], from: 2020, to: 2021, ids: ['cadillac-escalade'] },
  { make: 'chevrolet', models: ['corvette'], from: 2019, to: 2020,
    ids: ['chevrolet-corvette-c8-stingray', 'chevrolet-corvette-stingray', 'chevrolet-corvette-c8-z06', 'chevrolet-corvette-z06-c8'] },
  { make: 'ferrari', models: ['458', '458 italia', '458 spider', '458 speciale'], from: 2009, to: 2011,
    ids: ['ferrari-458-italia', 'ferrari-458-spider', 'ferrari-458-speciale'] },
  { make: 'ferrari', models: ['488', '488 gtb', '488 spider', '488 pista'], from: 2015, to: 2016,
    ids: ['ferrari-488-gtb', 'ferrari-488-spider', 'ferrari-488-pista'] },
  { make: 'ferrari', models: ['f8', 'f8 tributo', 'f8 spider'], from: 2019, to: 2019,
    ids: ['ferrari-f8-tributo', 'ferrari-f8-tributo-tributo', 'ferrari-f8-spider'] },
  { make: 'ferrari', models: ['sf90', 'sf90 stradale', 'sf90 spider'], from: 2019, to: 2020,
    ids: ['ferrari-sf90-stradale', 'ferrari-sf90-stradale-stradale', 'ferrari-sf90-spider'] },
  { make: 'ferrari', models: ['roma'], from: 2019, to: 2020, ids: ['ferrari-roma'] },
  { make: 'ferrari', models: ['296', '296 gtb', '296 gts'], from: 2021, to: 2022,
    ids: ['ferrari-296-gtb', 'ferrari-296-gtb-gtb', 'ferrari-296-gts'] },
  { make: 'ferrari', models: ['812', '812 superfast', '812 gts', '812 competizione'], from: 2017, to: 2017,
    ids: ['ferrari-812-superfast', 'ferrari-812-gts', 'ferrari-812-competizione'] },
  { make: 'ferrari', models: ['purosangue'], from: 2022, to: 2023, ids: ['ferrari-purosangue'] },
  { make: 'ferrari', models: ['laferrari'], from: 2013, to: 2013, ids: ['ferrari-laferrari'] },
  { make: 'ford', models: ['mustang'], from: 2022, to: 2024, ids: ['ford-mustang-s650-gt', 'ford-mustang-gt'] },
  { make: 'genesis', models: ['g90'], from: 2021, to: 2022, ids: ['genesis-g90'] },
  { make: 'honda', models: ['civic'], from: 2021, to: 2022, ids: ['honda-civic'] },
  { make: 'honda', models: ['accord'], from: 2022, to: 2023, ids: ['honda-accord'] },
  { make: 'honda', models: ['cr v'], from: 2022, to: 2023, ids: ['honda-cr-v'] },
  { make: 'honda', models: ['fit', 'jazz'], from: 2020, to: 2020, ids: ['honda-fit'] },
  { make: 'hyundai', models: ['elantra'], from: 2020, to: 2021, ids: ['hyundai-elantra'] },
  { make: 'hyundai', models: ['sonata'], from: 2019, to: 2020, ids: ['hyundai-sonata'] },
  { make: 'kia', models: ['forte', 'k3', 'cerato'], from: 2018, to: 2021, ids: ['kia-forte'] },
  { make: 'kia', models: ['ev9'], from: 2023, to: 2024, ids: ['kia-ev9'] },
  { make: 'lamborghini', models: ['huracan'], from: 2014, to: 2014,
    ids: ['lamborghini-huracan-lp610-4', 'lamborghini-huracán-lp610-4', 'lamborghini-huracan-evo', 'lamborghini-huracan-performante',
      'lamborghini-huracan-sto', 'lamborghini-huracan-tecnica', 'lamborghini-huracan-sterrato'] },
  { make: 'lamborghini', models: ['urus'], from: 2018, to: 2018, ids: ['lamborghini-urus'] },
  { make: 'lamborghini', models: ['revuelto'], from: 2023, to: 2024, ids: ['lamborghini-revuelto'] },
  { make: 'lexus', models: ['ls'], from: 2017, to: 2018, ids: ['lexus-ls'] },
  { make: 'lexus', models: ['es'], from: 2018, to: 2019, ids: ['lexus-es'] },
  { make: 'lexus', models: ['rx'], from: 2022, to: 2023, ids: ['lexus-rx'] },
  { make: 'mazda', models: ['cx 5'], from: 2017, to: 2021, ids: ['mazda-cx-5'] },
  { make: 'mazda', models: ['3', 'mazda3', 'mazda 3'], from: 2019, to: 2019, ids: ['mazda-mazda3'] },
  { make: 'mazda', models: ['mx 5', 'mx 5 miata'], from: 2015, to: 2015, ids: ['mazda-mx-5-miata'] },
  { make: 'maserati', models: ['mc20'], from: 2020, to: 2022, ids: ['maserati-mc20', 'maserati-mc20-cielo'] },
  { make: 'mclaren', models: ['570s'], from: 2015, to: 2015, ids: ['mclaren-570s'] },
  { make: 'mclaren', models: ['600lt'], from: 2018, to: 2018, ids: ['mclaren-600lt'] },
  { make: 'mclaren', models: ['720s'], from: 2017, to: 2017, ids: ['mclaren-720s'] },
  { make: 'mclaren', models: ['750s'], from: 2023, to: 2023, ids: ['mclaren-750s'] },
  { make: 'mclaren', models: ['765lt'], from: 2020, to: 2020, ids: ['mclaren-765lt'] },
  { make: 'mclaren', models: ['artura'], from: 2021, to: 2022, ids: ['mclaren-artura'] },
  { make: 'mercedes benz', models: ['maybach s klasse', 'maybach s class', 's class maybach'], from: 2020, to: 2021,
    ids: ['mercedes-maybach-s-class', 'mercedes-maybach-s-class-maybach'] },
  { make: 'mercedes benz', models: ['s klasse', 's class'], from: 2020, to: 2021, ids: ['mercedes-s-class-w223', 'mercedes-benz-s-class'] },
  { make: 'nissan', models: ['gt r'], from: 2007, to: 2017, ids: ['nissan-gt-r-r35', 'nissan-gt-r-nismo', 'nissan-gt-r-nismo-r35'] },
  { make: 'nissan', models: ['z'], from: 2021, to: 2023, ids: ['nissan-z'] },
  { make: 'nissan', models: ['x trail'], from: 2021, to: 2022, ids: ['nissan-x-trail'] },
  { make: 'nissan', models: ['note'], from: 2020, to: 2021, ids: ['nissan-note'] },
  { make: 'porsche', models: ['911'], from: 2018, to: 2019,
    ids: ['porsche-911-carrera-992', 'porsche-911-carrera', 'porsche-911-turbo', 'porsche-911-turbo-s-992', 'porsche-911-gt3-992',
      'porsche-911-gt3', 'porsche-911-gt3-rs', 'porsche-911-gt3-rs-992', 'porsche-911-dakar'] },
  { make: 'porsche', models: ['911'], from: 2004, to: 2005, ids: ['porsche-911-carrera-997'] },
  { make: 'porsche', models: ['911'], from: 1997, to: 1998, ids: ['porsche-911-carrera-996', 'porsche-911-carrera-cabriolet-996'] },
  { make: 'porsche', models: ['taycan'], from: 2019, to: 2020, ids: ['porsche-taycan'] },
  { make: 'porsche', models: ['macan'], from: 2014, to: 2021, ids: ['porsche-macan'] },
  { make: 'porsche', models: ['panamera'], from: 2016, to: 2017, ids: ['porsche-panamera'] },
  { make: 'porsche', models: ['cayman', '718 cayman'], from: 2016, to: 2016, ids: ['porsche-718-cayman', 'porsche-cayman-gt4-rs'] },
  { make: 'porsche', models: ['boxster', '718 boxster'], from: 2016, to: 2016, ids: ['porsche-718-boxster'] },
  { make: 'rolls royce', models: ['ghost'], from: 2020, to: 2021, ids: ['rolls-royce-ghost'] },
  { make: 'rolls royce', models: ['cullinan'], from: 2018, to: 2018, ids: ['rolls-royce-cullinan'] },
  { make: 'rolls royce', models: ['phantom'], from: 2017, to: 2018, ids: ['rolls-royce-phantom'] },
  { make: 'subaru', models: ['outback'], from: 2019, to: 2022, ids: ['subaru-outback'] },
  { make: 'tesla', models: ['model 3'], from: 2023, to: 2024, ids: ['tesla-model-3'] },
  { make: 'tesla', models: ['model y'], from: 2020, to: 2020, ids: ['tesla-model-y'] },
  { make: 'toyota', models: ['supra'], from: 1996, to: 1996, ids: ['toyota-supra'] },
  { make: 'toyota', models: ['supra', 'gr supra'], from: 2019, to: 2020, ids: ['toyota-gr-supra-a90', 'toyota-supra-gr-supra'] },
  { make: 'toyota', models: ['camry'], from: 2017, to: 2018, ids: ['toyota-camry', 'toyota-camry-xv70'] },
  { make: 'toyota', models: ['corolla'], from: 2018, to: 2019, ids: ['toyota-corolla'] },
  { make: 'toyota', models: ['prius'], from: 2022, to: 2023, ids: ['toyota-prius'] },
  { make: 'toyota', models: ['rav 4', 'rav4'], from: 2018, to: 2019, ids: ['toyota-rav4'] },
  { make: 'toyota', models: ['yaris'], from: 2019, to: 2020, ids: ['toyota-yaris'] },
  { make: 'toyota', models: ['gr86', 'gr 86'], from: 2021, to: 2022, ids: ['toyota-gr86'] },
  { make: 'volkswagen', models: ['golf'], from: 2019, to: 2020, ids: ['volkswagen-golf'] },
  { make: 'volkswagen', models: ['tiguan'], from: 2023, to: 2024, ids: ['volkswagen-tiguan'] },
  { make: 'byd', models: ['seal'], from: 2022, to: 2023, ids: ['byd-seal'] },
  { make: 'byd', models: ['atto 3'], from: 2022, to: 2022, ids: ['byd-atto-3'] },
];

/** CarNET make spellings → normalised make used above. */
export const CARNET_MAKE_ALIASES: Record<string, string> = {
  'mercedes': 'mercedes benz',
  'mercedes amg': 'mercedes benz',
  'vw': 'volkswagen',
  'rolls': 'rolls royce',
};
