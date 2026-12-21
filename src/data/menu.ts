export type Dish = {
  id: string;
  name: string;
  nameMr?: string;
  desc: string;
  price: number; // INR
  category: CategoryId;
  image?: string;
  heat?: 0 | 1 | 2 | 3;
  jain?: boolean;
  signature?: boolean;
};

export type CategoryId = "thali" | "maharashtrian" | "mains" | "rice" | "drinks";

export const CATEGORIES: { id: CategoryId; name: string; blurb: string }[] = [
  { id: "thali", name: "Thalis", blurb: "Unlimited refills on dal, rice and bhakri." },
  { id: "maharashtrian", name: "Maharashtrian", blurb: "The dishes people pull off the highway for." },
  { id: "mains", name: "Curries", blurb: "Slow gravies, served in copper." },
  { id: "rice", name: "Rice and breads", blurb: "From the tandoor and the tawa." },
  { id: "drinks", name: "Drinks and sweets", blurb: "Cooling, to finish." },
];

export const MENU: Dish[] = [
  { id: "thali-kesari", name: "Kesari thali", nameMr: "केसरी थाळी", category: "thali", price: 280, image: "media/thali.jpg", signature: true, heat: 1,
    desc: "Varan, bharli vangi, matki usal, koshimbir, puran poli, chapati, jeera rice, papad and solkadhi on a brass plate." },
  { id: "thali-mini", name: "Mini thali", category: "thali", price: 190, heat: 1, jain: true,
    desc: "Two sabzis, dal, rice, three chapatis and a sweet. Made for a quick stop on the road." },
  { id: "thali-shahi", name: "Shahi thali", category: "thali", price: 340, heat: 1,
    desc: "Paneer butter masala, dal makhani, veg kolhapuri, naan, biryani, raita and gulab jamun." },

  { id: "misal", name: "Kolhapuri misal pav", nameMr: "मिसळ पाव", category: "maharashtrian", price: 130, image: "media/misal.jpg", heat: 3, signature: true,
    desc: "Sprouted matki in a fiery kat, topped with farsan, onion and lemon, with buttered pav." },
  { id: "puran", name: "Puran poli with ghee", nameMr: "पुरणपोळी", category: "maharashtrian", price: 120, image: "media/puran.jpg", heat: 0,
    desc: "Chana dal and jaggery flatbread, a spoon of warm ghee, and katachi amti alongside." },
  { id: "thalipeeth", name: "Thalipeeth", category: "maharashtrian", price: 110, heat: 1,
    desc: "Multigrain bhajani flatbread with white butter and thecha." },
  { id: "pithla", name: "Pithla bhakri", category: "maharashtrian", price: 150, heat: 2,
    desc: "Besan pithla, jowar bhakri, raw onion and green chilli thecha." },
  { id: "sabudana", name: "Sabudana vada", category: "maharashtrian", price: 90, heat: 1, jain: true,
    desc: "Crisp sago and peanut fritters with sweet curd." },
  { id: "vadapav", name: "Vada pav", category: "maharashtrian", price: 40, heat: 2,
    desc: "Two of them, with fried chilli and dry garlic chutney." },

  { id: "paneer", name: "Paneer butter masala", category: "mains", price: 240, image: "media/paneer.jpg", heat: 1,
    desc: "Soft paneer in a tomato and cashew gravy, finished with cream and kasuri methi." },
  { id: "vangi", name: "Bharli vangi", category: "mains", price: 190, heat: 2,
    desc: "Baby brinjals stuffed with peanut, coconut and goda masala." },
  { id: "kolhapuri", name: "Veg kolhapuri", category: "mains", price: 210, heat: 3,
    desc: "Mixed vegetables in a dark, roasted Kolhapuri masala." },
  { id: "shev", name: "Shev bhaji", category: "mains", price: 170, heat: 2,
    desc: "Thick shev in a spicy onion and coconut rassa, Khandeshi style." },
  { id: "dal", name: "Dal tadka", category: "mains", price: 160, heat: 1, jain: true,
    desc: "Yellow dal tempered with ghee, cumin and red chilli." },

  { id: "biryani", name: "Veg dum biryani", category: "rice", price: 220, image: "media/biryani.jpg", heat: 2,
    desc: "Sealed and slow-cooked in a clay handi, with mint raita." },
  { id: "jeera", name: "Jeera rice", category: "rice", price: 130, heat: 0, jain: true, desc: "Basmati with ghee and toasted cumin." },
  { id: "naan", name: "Butter naan", category: "rice", price: 45, heat: 0, desc: "From the tandoor, brushed with butter." },
  { id: "bhakri", name: "Jowar bhakri", category: "rice", price: 30, heat: 0, jain: true, desc: "Hand-patted on the tawa." },
  { id: "roti", name: "Tandoori roti", category: "rice", price: 25, heat: 0, desc: "Whole wheat, from the tandoor." },

  { id: "chaas", name: "Masala chaas", category: "drinks", price: 50, image: "media/chaas.jpg", heat: 0,
    desc: "Spiced buttermilk with roasted cumin and coriander, in a copper tumbler." },
  { id: "kokum", name: "Kokum sharbat", category: "drinks", price: 60, heat: 0, jain: true, desc: "Sweet-sour and cooling, from Konkan kokum." },
  { id: "chai", name: "Cutting chai", category: "drinks", price: 20, heat: 0, desc: "Strong, sweet, with ginger." },
  { id: "jamun", name: "Gulab jamun", category: "drinks", price: 70, heat: 0, desc: "Two, warm, in cardamom syrup." },
  { id: "shrikhand", name: "Shrikhand", category: "drinks", price: 80, heat: 0, jain: true, desc: "Hung curd with saffron and charoli." },
];

export const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
