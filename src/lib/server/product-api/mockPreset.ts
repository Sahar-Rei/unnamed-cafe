import { ProductSchema } from "../../shared/schemas";
import type { Product } from "../../shared/types";

const milk = {
  id: "milk", name: "Milk", required: true, multi: false,
  options: [{ id: "dairy", name: "Dairy", priceDeltaCents: 0 }, { id: "oat", name: "Oat", priceDeltaCents: 60 }],
};
const extras = {
  id: "extras", name: "Extras", required: false, multi: true,
  options: [{ id: "shot", name: "Extra shot", priceDeltaCents: 90 }, { id: "vanilla", name: "Vanilla", priceDeltaCents: 50 }],
};

export const MOCK_PRODUCTS: Product[] = [
  { id: "demo-flat-white", name: "Flat White", category: "coffee", priceCents: 420, featured: true, description: "Double ristretto, silky milk.", modifiers: [milk, extras] },
  { id: "demo-cold-brew", name: "Cold Brew", category: "coffee", priceCents: 450, dietary: ["vegan"], description: "Steeped for 18 hours." },
  { id: "demo-matcha", name: "Matcha Latte", category: "tea", priceCents: 480, modifiers: [milk], description: "Stone-ground matcha." },
  { id: "demo-croissant", name: "Butter Croissant", category: "pastry", priceCents: 350, dietary: ["vegetarian"], featured: true, description: "Laminated in house." },
  { id: "demo-brownie", name: "Flourless Brownie", category: "pastry", priceCents: 390, dietary: ["gluten-free"], description: "Dark and fudgy." },
].map((p) => ProductSchema.parse(p));
