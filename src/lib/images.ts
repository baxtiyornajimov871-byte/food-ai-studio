export const FOOD_IMAGES = {
  hero: '/src/assets/images/hero_restaurant_feast_1796367722822.jpg',
  burgers: '/src/assets/images/cat_burgers_1796367723707.jpg',
  pizzas: '/src/assets/images/cat_pizzas_1796367725361.jpg',
  lavash: '/src/assets/images/cat_lavash_doner_1796367724503.jpg',
  drinks: '/src/assets/images/cat_drinks_1796367724849.jpg',
  sides: '/src/assets/images/cat_sides_salads_1796367724797.jpg',
} as const;

export const IMAGE_PRESET_OPTIONS = [
  { label: 'Burgerlar', url: FOOD_IMAGES.burgers },
  { label: 'Pizzalar', url: FOOD_IMAGES.pizzas },
  { label: 'Lavash va Doner', url: FOOD_IMAGES.lavash },
  { label: 'Ichimliklar', url: FOOD_IMAGES.drinks },
  { label: 'Fri va Salatlar', url: FOOD_IMAGES.sides },
];
