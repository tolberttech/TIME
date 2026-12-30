// A password for the office to read out on the phone: easy to say and type, used once, then replaced by the person.
import { randomInt } from "node:crypto";

const WORDS = "mango river table green canoe yellow garden market rice window basket mountain cotton pepper forest silver bridge candle orange kitchen palm rabbit planet coffee ladder ocean pencil sugar tiger village water zebra button carpet dinner engine farmer guitar hammer island jacket lemon morning needle onion parrot ribbon school tomato umbrella velvet winter bottle circle donkey feather ginger honey insect jungle kettle".split(" ");

export const temporaryPassword = () => [...Array.from({ length: 3 }, () => WORDS[randomInt(WORDS.length)]), randomInt(20, 100)].join("-");
