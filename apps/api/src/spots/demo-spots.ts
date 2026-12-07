import type { SpotInput } from '@soussdrive/shared';

/**
 * Lieux de démonstration de l'onglet « Découvrir le Souss », dans l'ordre « Populaires ».
 *
 * Positions : Wikipédia, OpenStreetMap ou le tourisme officiel de la région. Provinces : Wikipédia
 * et les limites administratives d'OpenStreetMap. Les notes d'affluence sont des tendances
 * générales (week-ends, été, vacances), pas des mesures. `commons` liste les titres de fichiers
 * Wikimedia Commons (licence CC BY, CC BY-SA ou domaine public, vérifiée) téléchargés par
 * `pnpm --filter api spots:photos`.
 */
export type DemoSpot = Omit<SpotInput, 'published'> & { commons: string[] };

/**
 * Écritures possibles d'un nom de lieu de démonstration, apostrophe droite (') ou typographique (’).
 * Le seed et le script de photos s'en servent pour retrouver un lieu déjà créé sous l'ancienne écriture.
 */
export function demoNameVariants(name: string): string[] {
  return [...new Set([name, name.replaceAll('’', "'"), name.replaceAll("'", '’')])];
}

export const DEMO_SPOTS: DemoSpot[] = [
  {
    name: 'Paradise Valley',
    city: 'Taghazout',
    province: 'Agadir Ida-Outanane',
    lat: 30.5894,
    lng: -9.5228,
    crowdNote: 'Souvent fréquenté les week-ends et en été, plus calme en semaine le matin.',
    description:
      "Partie de la vallée de la rivière Tamraght, dans le Haut Atlas, à environ 20 km au nord d’Agadir. La vallée est connue pour ses bassins rocheux, ses petites cascades saisonnières et ses palmiers.",
    commons: ['File:Paradise_Valley_palmiers.jpg'],
  },
  {
    name: 'Taghazout',
    city: 'Taghazout',
    province: 'Agadir Ida-Outanane',
    lat: 30.5436,
    lng: -9.7094,
    crowdNote: 'Animé en saison de surf et les week-ends d’été, plus calme en semaine.',
    description:
      "Village de la côte atlantique, à mi-chemin entre Agadir et le cap Ghir, dans la préfecture d’Agadir Ida-Outanane. Il offre de longues plages et des spots de surf réputés.",
    commons: ['File:Taghazout_street_-_2026-02-02.jpg'],
  },
  {
    name: 'Imsouane',
    city: 'Imsouane',
    province: 'Agadir Ida-Outanane',
    lat: 30.8433,
    lng: -9.8186,
    crowdNote: 'Plus fréquenté les week-ends et en été, plus calme en semaine.',
    description:
      "Village de la côte atlantique, à environ 70 km au nord d’Agadir et 100 km au sud d’Essaouira. Son nom viendrait du berbère et désignerait la baie où s’engouffre la mer.",
    commons: ['File:Plage_Sud_Imsouane_-_2023.jpg'],
  },
  {
    name: 'Tafraout',
    city: 'Tafraout',
    province: 'Tiznit',
    lat: 29.7167,
    lng: -8.9667,
    crowdNote: 'Plus de visiteurs pendant les vacances et les week-ends, plus calme en semaine.',
    description:
      "Petite ville du Petit Atlas, à 1 200 m d’altitude, au cœur de la vallée des Ammeln, dans la province de Tiznit. Les villages voisins sont réputés pour leurs palmeraies et leurs vergers d’amandiers et d’oliviers.",
    commons: ['File:Napoleon’s_Hat_in_Morocco_Tafraoute.jpeg'],
  },
  {
    name: 'Agadir Oufella',
    city: 'Agadir',
    province: 'Agadir Ida-Outanane',
    lat: 30.4303,
    lng: -9.6247,
    crowdNote: 'Plus de monde en fin d’après-midi et le week-end, plus calme le matin.',
    description:
      "Kasbah et monument historique, au sommet d’une colline au nord du port d’Agadir, à plus de 236 m au-dessus de la mer. Une grande partie de l’ancienne ville a été endommagée par le séisme de 1960.",
    commons: ['File:AGADIR_OFELLA.jpg'],
  },
  {
    name: 'Cap Ghir',
    city: 'Tamri',
    province: 'Agadir Ida-Outanane',
    lat: 30.632,
    lng: -9.8822,
    crowdNote: 'Fréquenté surtout les week-ends et en été, plus calme en semaine.',
    description:
      "Promontoire de la côte atlantique, à une quarantaine de kilomètres au nord-ouest d’Agadir par la route nationale 1. Son phare fonctionne depuis 1932.",
    commons: ['File:Lighthouse_Cap_Ghir-IMGP0738.jpg'],
  },
  {
    name: 'Parc national Souss-Massa',
    city: 'Massa',
    province: 'Chtouka-Aït Baha',
    lat: 30.075,
    lng: -9.67,
    crowdNote: 'Peu de monde en semaine, un peu plus les week-ends et pendant les vacances.',
    description:
      "Parc national créé en 1991, sur 33 800 hectares entre Agadir et Tiznit, autour de l’embouchure de l’oued Massa. On y observe des mammifères comme les mangoustes, les chacals et les gazelles, et des oiseaux comme les hérons et les cormorans.",
    commons: ['File:Viewpoint_Massa_Delta_Souss-Massa_Park_Oct25_A7CR_08026.jpg'],
  },
  {
    name: "Cascades d’Imouzzer",
    city: 'Imouzzer',
    province: 'Agadir Ida-Outanane',
    lat: 30.673,
    lng: -9.48,
    crowdNote: 'Plus de visiteurs les week-ends ; le débit des cascades dépend des pluies.',
    description:
      "Cascades de la commune d’Imouzzer des Ida-Outanane, dans la préfecture d’Agadir Ida-Outanane. Leur débit est plus fort les années humides. La commune est aussi réputée pour ses amandes et son miel.",
    commons: ['File:Immouzzer_cascade_voile_de_la_mariée.jpg'],
  },
  {
    name: 'Remparts de Taroudant',
    city: 'Taroudant',
    province: 'Taroudant',
    lat: 30.471,
    lng: -8.8806,
    crowdNote: 'Plus animé en fin de journée et le week-end, plus calme le matin.',
    description:
      "Ville de la vallée du Souss, à environ 80 km à l’est d’Agadir, le long de l’oued Souss. Une muraille entoure la vieille ville ; la photo montre sa porte principale.",
    commons: ['File:Taroudannt_main_gate.jpg'],
  },
  {
    name: 'Vallée des Ameln',
    city: 'Tafraout',
    province: 'Tiznit',
    lat: 29.7427,
    lng: -8.9616,
    crowdNote: 'Plus de visiteurs pendant les vacances et les week-ends, calme en semaine.',
    description:
      "Vallée de l’Anti-Atlas autour de Tafraout, dans la province de Tiznit. Ses villages sont réputés pour leurs palmeraies et leurs vergers d’amandiers et d’oliviers.",
    commons: ['File:Ameln_Valley.jpg'],
  },
  {
    name: 'Plage de Tamraght',
    city: 'Tamraght',
    province: 'Agadir Ida-Outanane',
    lat: 30.5111,
    lng: -9.6758,
    crowdNote: 'Plus de monde en saison de surf et les week-ends d’été, calme en semaine.',
    description:
      "Village berbère à 15 km au nord d’Agadir, entre Aourir et Taghazout, au bord de l’Atlantique. Ses plages sont restées sauvages et les surfeurs y sont nombreux.",
    commons: ['File:Tamraght-daleharvey-03-beach.jpg'],
  },
  {
    name: 'Aglou Plage',
    city: 'Aglou',
    province: 'Tiznit',
    lat: 29.775,
    lng: -9.8669,
    crowdNote: 'Animé les week-ends d’été, calme en semaine le matin.',
    description:
      "Plage du village d’Aglou, sur l’Atlantique, à environ 17 km de Tiznit, dont il est considéré comme l’extension maritime. Le tourisme s’y développe depuis l’ouverture de la route vers Tiznit en 2009.",
    commons: ['File:Aglou_Beach_under_the_sun.jpg'],
  },
  {
    name: 'Médina de Tiznit',
    city: 'Tiznit',
    province: 'Tiznit',
    lat: 29.7,
    lng: -9.7269,
    crowdNote: 'Plus animée en fin d’après-midi et le week-end, plus calme le matin.',
    description:
      "Tiznit a été fondée en 1882 par le sultan Hassan Ier. Une muraille construite en 1883 entoure toujours l’ancienne médina. La ville est à 81 km au sud d’Agadir et chef-lieu de la province de Tiznit.",
    commons: ['File:Tiznit_Gate.jpg'],
  },
  {
    name: 'Pierres peintes de Tafraout',
    city: 'Tafraout',
    province: 'Tiznit',
    lat: 29.6682,
    lng: -8.9743,
    crowdNote: 'Site en plein air : plus de monde les week-ends et en vacances, calme tôt le matin.',
    description:
      "Blocs rocheux et montagnes peints près de Tafraout par l’artiste Jean Verame, dans le paysage de l’Anti-Atlas. Cette intervention relève du land art.",
    commons: ['File:Painted_rocks_near_Tafraout_by_Jean_Verame.jpg'],
  },
  {
    name: 'Plage de Tifnit',
    city: 'Tifnit',
    province: 'Chtouka-Aït Baha',
    lat: 30.2015,
    lng: -9.6414,
    crowdNote: 'Côte sauvage : plus de monde les week-ends d’été, très calme en semaine.',
    description:
      "Côte atlantique de la province de Chtouka-Aït Baha, à environ 40 km au sud d’Agadir, entre les estuaires du Souss et de la Massa, dans le parc national de Souss-Massa. Le village de pêcheurs qui la bordait a été démoli en décembre 2023.",
    commons: ['File:Tifnit_sunset.jpg'],
  },
  {
    name: 'Tiout',
    city: 'Tiout',
    province: 'Taroudant',
    lat: 30.3857,
    lng: -8.6949,
    crowdNote: 'Peu fréquenté, un peu plus les week-ends et pendant les vacances.',
    description:
      "Petite commune rurale de la province de Taroudant, avec sa kasbah et son oasis.",
    commons: ['File:Tiout,_Morocco_-_The_Kasbah.jpg'],
  },
  {
    name: 'Taliouine',
    city: 'Taliouine',
    province: 'Taroudant',
    lat: 30.53,
    lng: -7.9247,
    crowdNote: 'Plus de visiteurs autour de la récolte du safran, en général en novembre.',
    description:
      "Ville de la province de Taroudant, sur la route nationale entre Ouarzazate et Agadir. C’est le centre de production du safran du Maroc ; un festival du safran s’y tient chaque année, en général en novembre.",
    commons: ['File:Taliouine_Kasbah.jpg'],
  },
  {
    name: "Gorges d’Aït Mansour",
    city: 'Afella Ighir',
    province: 'Tiznit',
    lat: 29.547,
    lng: -8.872,
    crowdNote: 'Peu fréquenté, un peu plus les week-ends et pendant les vacances.',
    description:
      "Gorges et vallée d’Aït Mansour, dans le cercle de Tafraout, à une vingtaine de kilomètres au sud-est de Tafraout. Une palmeraie et un village occupent le fond de la vallée, sous des falaises rouges.",
    commons: ['File:Ait_Mansour.jpg'],
  },
  {
    name: 'Kasbah de Tizourgane',
    city: 'Tizourgane',
    province: 'Chtouka-Aït Baha',
    lat: 29.8869,
    lng: -9.0019,
    crowdNote: 'Peu fréquentée, un peu plus les week-ends et pendant les vacances.',
    description:
      "Village fortifié de l’Anti-Atlas occidental, sur un sommet à environ 1 150 m, entre Aït Baha et Tafraout. Il ne compte qu’une cinquantaine de maisons.",
    commons: ['File:Tizourgane_Ida_Ougnidif_1.jpg'],
  },
  {
    name: "Empreintes de dinosaures d’Anza",
    city: 'Anza, Agadir',
    province: 'Agadir Ida-Outanane',
    lat: 30.4458,
    lng: -9.6608,
    crowdNote: 'Visible à marée basse seulement ; plus de monde les week-ends.',
    description:
      "Empreintes de dinosaures dans la roche, au bord de l’océan, à une quinzaine de minutes d’Agadir par la route nationale 1. Elles datent d’environ 85 millions d’années. À voir à marée basse : la mer les recouvre à marée haute.",
    commons: ['File:Dinospuren_Anza_PC120156.jpg'],
  },
];
