// A small set of everyday basics, so the diary works offline from day one.
// Values are per 100 g (or 100 ml), rough averages from public food tables
// (USDA FoodData Central style). Anything you scan or type in yourself is
// kept in your own library and shows first.
import type { FoodItem } from '../../types';

type Row = [id: string, name: string, kcal: number, protein: number, carbs: number, fat: number, serving?: number, unit?: 'g' | 'ml'];

const ROWS: Row[] = [
  ['egg', 'Egg', 143, 12.6, 0.7, 9.5, 55],
  ['chicken-breast', 'Chicken breast, cooked', 165, 31, 0, 3.6, 150],
  ['chicken-thigh', 'Chicken thigh, cooked', 209, 26, 0, 10.9, 120],
  ['beef-mince', 'Beef mince 10% fat, raw', 176, 20, 0, 10, 125],
  ['pork-loin', 'Pork loin, cooked', 242, 27, 0, 14, 150],
  ['salmon', 'Salmon, cooked', 208, 20, 0, 13, 125],
  ['tuna-water', 'Tuna in water, drained', 116, 26, 0, 0.8, 80],
  ['ham', 'Ham, sliced', 145, 21, 1.5, 6, 30],
  ['greek-yogurt', 'Greek yogurt 2%', 73, 10, 3.9, 2, 150],
  ['yogurt', 'Plain yogurt 3.5%', 61, 3.5, 4.7, 3.3, 150],
  ['milk', 'Milk 1.5%', 47, 3.4, 4.8, 1.5, 250, 'ml'],
  ['cottage', 'Cottage cheese', 98, 11, 3.4, 4.3, 100],
  ['telemea', 'Telemea (white cheese)', 270, 17, 1, 22, 30],
  ['cheese', 'Hard cheese (cascaval)', 360, 25, 1, 28, 30],
  ['whey', 'Whey protein powder', 400, 78, 8, 6, 30],
  ['oats', 'Oats', 389, 16.9, 66, 6.9, 50],
  ['bread-white', 'White bread', 265, 9, 49, 3.2, 35],
  ['bread-whole', 'Wholemeal bread', 247, 13, 41, 3.4, 35],
  ['rice-cooked', 'Rice, cooked', 130, 2.7, 28, 0.3, 180],
  ['pasta-cooked', 'Pasta, cooked', 158, 5.8, 31, 0.9, 200],
  ['potato', 'Potatoes, boiled', 87, 1.9, 20, 0.1, 200],
  ['fries', 'French fries', 312, 3.4, 41, 15, 120],
  ['polenta', 'Polenta (mamaliga), cooked', 70, 1.6, 15, 0.3, 200],
  ['lentils', 'Lentils, cooked', 116, 9, 20, 0.4, 150],
  ['beans', 'Beans, cooked', 127, 8.7, 22.8, 0.5, 150],
  ['banana', 'Banana', 89, 1.1, 22.8, 0.3, 120],
  ['apple', 'Apple', 52, 0.3, 13.8, 0.2, 180],
  ['orange', 'Orange', 47, 0.9, 11.8, 0.1, 150],
  ['berries', 'Strawberries', 32, 0.7, 7.7, 0.3, 150],
  ['broccoli', 'Broccoli', 34, 2.8, 7, 0.4, 100],
  ['tomato', 'Tomato', 18, 0.9, 3.9, 0.2, 120],
  ['cucumber', 'Cucumber', 15, 0.7, 3.6, 0.1, 150],
  ['salad', 'Mixed salad leaves', 17, 1.4, 3, 0.2, 60],
  ['avocado', 'Avocado', 160, 2, 8.5, 14.7, 80],
  ['olive-oil', 'Olive oil', 884, 0, 0, 100, 10],
  ['butter', 'Butter', 717, 0.9, 0.1, 81, 10],
  ['peanut-butter', 'Peanut butter', 588, 25, 20, 50, 15],
  ['almonds', 'Almonds', 579, 21, 22, 50, 30],
  ['dark-choc', 'Dark chocolate 70%', 598, 7.8, 46, 43, 20],
  ['chips', 'Crisps (chips)', 536, 7, 53, 35, 30],
  ['pizza', 'Pizza', 266, 11, 33, 10, 300],
  ['honey', 'Honey', 304, 0.3, 82, 0, 15],
  ['sugar', 'Sugar', 387, 0, 100, 0, 5],
  ['coffee', 'Coffee, black', 2, 0.3, 0, 0, 200, 'ml'],
  ['coffee-milk', 'Coffee with milk', 25, 1.4, 2, 0.8, 250, 'ml'],
  ['oj', 'Orange juice', 45, 0.7, 10.4, 0.2, 250, 'ml'],
  ['cola', 'Cola', 42, 0, 10.6, 0, 330, 'ml'],
  ['beer', 'Beer', 43, 0.5, 3.6, 0, 500, 'ml'],
];

export const BASIC_FOODS: FoodItem[] = ROWS.map(([id, name, kcal, protein, carbs, fat, serving, unit]) => ({
  id: `basic:${id}`, name, unit: unit ?? 'g', per100: { kcal, protein, carbs, fat }, serving, source: 'basic',
}));
