import type { FoodGroup, FoodTag, NutrientKey } from '../types';

export const GROUP_LABEL: Record<FoodGroup, string> = {
  cereais: 'Cereais, pães e massas',
  leguminosas: 'Feijões e leguminosas',
  verduras: 'Verduras, legumes e raízes',
  frutas: 'Frutas',
  carnes: 'Carnes e aves',
  pescados: 'Peixes e frutos do mar',
  ovos: 'Ovos',
  leites: 'Leites e queijos',
  nozes: 'Castanhas e sementes',
  gorduras: 'Óleos e gorduras',
  bebidas: 'Bebidas',
  preparados: 'Pratos prontos',
  acucarados: 'Açúcares e doces',
  industrializados: 'Industrializados',
  miscelanea: 'Temperos e outros',
};

export const NUTRIENT_INFO: Record<NutrientKey, { label: string; unit: string; decimals: number; /** Valor diário de referência (IN Anvisa 75/2020, anexo II). */ vd?: number }> = {
  kcal: { label: 'Energia', unit: 'kcal', decimals: 0 },
  proteina: { label: 'Proteínas', unit: 'g', decimals: 1, vd: 50 },
  carbo: { label: 'Carboidratos', unit: 'g', decimals: 1 },
  acucar: { label: 'Açúcares', unit: 'g', decimals: 1 },
  fibra: { label: 'Fibras', unit: 'g', decimals: 1, vd: 25 },
  gordura: { label: 'Gorduras totais', unit: 'g', decimals: 1 },
  saturada: { label: 'Gorduras saturadas', unit: 'g', decimals: 1, vd: 20 },
  trans: { label: 'Gorduras trans', unit: 'g', decimals: 2 },
  colesterol: { label: 'Colesterol', unit: 'mg', decimals: 0 },
  sodio: { label: 'Sódio', unit: 'mg', decimals: 0, vd: 2000 },
  potassio: { label: 'Potássio', unit: 'mg', decimals: 0, vd: 3500 },
  calcio: { label: 'Cálcio', unit: 'mg', decimals: 0, vd: 1000 },
  ferro: { label: 'Ferro', unit: 'mg', decimals: 1, vd: 14 },
  magnesio: { label: 'Magnésio', unit: 'mg', decimals: 0, vd: 420 },
  zinco: { label: 'Zinco', unit: 'mg', decimals: 1, vd: 11 },
  vitC: { label: 'Vitamina C', unit: 'mg', decimals: 1, vd: 100 },
};

/** Limites da lupa "alto em" do rótulo brasileiro para sólidos, por 100 g (IN Anvisa 75/2020, anexo XV). */
export const HIGH_LIMITS = { solido: { saturada: 6, sodio: 600 }, liquido: { saturada: 3, sodio: 300 } } as const;

/** O que o grupo é e como usar no dia a dia (resumo educativo do Guia Alimentar para a População Brasileira). */
export const GROUP_TEXT: Record<FoodGroup, { about: string; use: string }> = {
  cereais: { about: 'Dão energia e fazem parte da base das refeições. As versões integrais têm mais fibras.', use: 'Use porções moderadas nas refeições principais, junto com feijão, legumes e uma proteína. Prefira integrais e massas simples.' },
  leguminosas: { about: 'Têm proteína vegetal, fibras, ferro e outros minerais, e costumam dar saciedade.', use: 'Coma todos os dias, se puder: feijão, lentilha, ervilha ou grão-de-bico. Deixe de molho antes de cozinhar e varie os tipos.' },
  verduras: { about: 'Têm fibras, vitaminas e minerais com poucas calorias.', use: 'Encha metade do prato no almoço e no jantar. Lave bem as cruas e varie as cores ao longo da semana.' },
  frutas: { about: 'Têm fibras, vitaminas e água.', use: 'Prefira a fruta inteira ao suco. Serve de sobremesa, lanche ou no café da manhã.' },
  carnes: { about: 'São fonte de proteína, ferro, zinco e vitamina B12.', use: 'Prefira cortes magros assados, cozidos ou grelhados, em porções moderadas. Alterne com peixe, ovos e feijões.' },
  pescados: { about: 'São fonte de proteína. Sardinha, atum e salmão também têm gorduras do tipo ômega-3.', use: 'Prefira assado, cozido ou grelhado e retire as espinhas. Se for enlatado, escorra o óleo.' },
  ovos: { about: 'São uma proteína prática, completa e barata.', use: 'Prefira cozido, mexido ou omelete com pouco óleo. Cozinhe bem a clara e a gema.' },
  leites: { about: 'São fonte de proteína e cálcio.', use: 'Prefira leite, iogurte natural e queijos simples. Queijos amarelos têm mais sal e gordura: use em pouca quantidade.' },
  nozes: { about: 'Têm gorduras insaturadas, fibras e minerais, e são muito calóricas.', use: 'Um punhado pequeno já é uma porção. Prefira sem sal e sem açúcar.' },
  gorduras: { about: 'Servem para cozinhar e temperar. São o grupo com mais calorias por grama.', use: 'Use pouco: um fio de azeite ou óleo por refeição já basta. Prefira óleos vegetais e azeite.' },
  bebidas: { about: 'Água é a melhor escolha para matar a sede.', use: 'Café e chá, de preferência sem açúcar. Bebidas açucaradas e alcoólicas ficam para ocasiões.' },
  preparados: { about: 'São pratos completos: o valor nutricional muda com a receita e a quantidade de óleo e sal.', use: 'Combine com salada ou legumes e observe o tamanho da porção.' },
  acucarados: { about: 'Têm muito açúcar e muitas calorias em pequenas porções.', use: 'Deixe para ocasiões escolhidas e em porção pequena. No dia a dia, prefira fruta.' },
  industrializados: { about: 'Costumam levar bastante sal ou gordura.', use: 'Leia o rótulo, use pouco e escorra conservas antes de comer.' },
  miscelanea: { about: 'São ingredientes usados em pequena quantidade para temperar ou preparar.', use: 'Tempere com alho, cebola, ervas e limão para precisar de menos sal.' },
};

/** Cuidado gerado a partir das características (vale para todo mundo, com ou sem condição marcada). */
export const TAG_CAUTION: Partial<Record<FoodTag, string>> = {
  alcool: 'Contém álcool. Não combine com direção, gravidez ou remédios que não permitem bebida.',
  'bebida-acucarada': 'Bebida com açúcar: soma calorias e quase não dá saciedade.',
  ultraprocessado: 'Ultraprocessado: o Guia Alimentar recomenda evitar no dia a dia.',
  embutido: 'Carne processada, com bastante sal.',
  fritura: 'Preparado em fritura: concentra calorias.',
  gluten: 'Contém ou costuma conter glúten.',
  lactose: 'Contém lactose.',
  oleaginosa: 'Pode causar alergia em algumas pessoas.',
  cafeina: 'Contém cafeína: evite no fim do dia se você dorme mal.',
};
