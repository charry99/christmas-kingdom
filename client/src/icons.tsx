// Christmas Kingdom: Eternal Winter — Premium Phase 2 interface icon set.
// Original inline SVG artwork (24x24 stroke glyphs, gold/emerald/crimson/ice
// palette via currentColor). Replaces emoji in the player interface; catalog
// entries (items, monsters, NPCs, cosmetics, achievements, events, zones)
// are mapped to a consistent glyph by id/kind so every panel shares one
// visual language. No external assets.
import type { CSSProperties } from "react";

export type IconName =
  | "bag" | "scroll" | "hammer" | "shop" | "tree" | "chat" | "people" | "menu"
  | "map" | "chart" | "trophy" | "shield" | "sword" | "heart" | "bolt" | "coin"
  | "star" | "gift" | "crown" | "lock" | "pin" | "check" | "x" | "gear" | "home"
  | "snow" | "flame" | "leaf" | "fish" | "pick" | "axe" | "compass" | "gem"
  | "food" | "key" | "castle" | "mail" | "mute" | "block" | "flag" | "search"
  | "bank" | "scale" | "sparkle" | "calendar" | "clock" | "target" | "book"
  | "user" | "logout" | "volume" | "plus" | "refresh" | "download" | "pencil"
  | "trash" | "eye" | "globe" | "ticket" | "bug" | "medal" | "sleigh" | "wrench"
  | "snowball" | "skull" | "paw" | "shirt" | "bow" | "train" | "bear" | "egg"
  | "carrot" | "pumpkin" | "berry" | "wood" | "ore" | "cape" | "halo" | "wreath"
  | "rink" | "dragon" | "ghost" | "wolf" | "bat" | "golem" | "sprite" | "imp"
  | "snowman" | "nutcracker" | "knight" | "queen" | "penguin" | "fox" | "owl"
  | "cat" | "reindeer" | "present" | "bauble" | "chair" | "candy" | "scale2"
  | "anvil" | "pot" | "sprout" | "target2" | "bell" | "door" | "party" | "guild"
  | "friends" | "settings" | "character" | "equipment" | "dungeon" | "boss"
  | "market" | "cosmetic" | "achievement" | "event" | "leaderboard" | "skill"
  | "quest" | "inventory" | "workshop" | "arena" | "online" | "offline" | "warn"
  | "info" | "chevron" | "pinFill" | "dice" | "hourglass" | "lantern" | "mountain";

const PATHS: Record<string, string[]> = {
  bag: ["M5 8h14l-1.2 12a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8Z", "M9 8V6a3 3 0 0 1 6 0v2", "M9 13h6"],
  scroll: ["M7 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8", "M7 4a2 2 0 1 0 0 4h11", "M11 12h6M11 16h4"],
  hammer: ["m14 5 5 5", "M12.5 3.5 20 11l-2.5 2.5L10 6Z", "m10.5 8.5-6 6a2.1 2.1 0 1 0 3 3l6-6"],
  shop: ["M4 7l1.5-3h13L20 7", "M4 7a2.7 2.7 0 0 0 5.3 0A2.7 2.7 0 0 0 14.7 7 2.7 2.7 0 0 0 20 7", "M5.5 10v10h13V10", "M9.5 20v-5h5v5"],
  tree: ["M12 3l4.5 6h-2.8L18 14.5h-3.4L19 20H5l4.4-5.5H6L10.3 9H7.5Z", "M12 20v-3"],
  chat: ["M4 5h16v11H9l-5 4Z", "M8 9h8M8 12.5h5"],
  people: ["M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z", "M3.5 20c.6-3 2.8-4.5 5.5-4.5S13.9 17 14.5 20", "M16 5.2a3.5 3.5 0 0 1 0 6.3M17.5 15.7c1.7.6 2.7 2 3 4.3"],
  menu: ["M5 7h14M5 12h14M5 17h14"],
  map: ["M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z", "M9 4v14M15 6v14"],
  chart: ["M5 20V10M10 20V4M15 20v-8M20 20V7"],
  trophy: ["M7 4h10v5a5 5 0 0 1-10 0Z", "M7 5H4a3 3 0 0 0 3.2 4M17 5h3a3 3 0 0 1-3.2 4", "M12 14v3M8.5 20h7M10 17h4l.7 3H9.3Z"],
  shield: ["M12 3l7 2.5v6c0 4.6-3 7.6-7 9.5C8 19.1 5 16.1 5 11.5v-6Z", "m9 11.5 2.2 2.2L15.5 9.5"],
  sword: ["M5 19 16.5 7.5", "M14 4l6 6-3.5 1L15 7.5Z", "m5 15 4 4M4 20l1.5-.5L5 18Z"],
  heart: ["M12 20s-7-4.3-9-9A5 5 0 0 1 12 6a5 5 0 0 1 9 5c-2 4.7-9 9-9 9Z"],
  bolt: ["M13 2 5 13.5h5L9.5 22 19 10h-5.5Z"],
  coin: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 6v12M15.5 8.2c-.7-1-2-1.4-3.5-1.4-2 0-3.4 1-3.4 2.4 0 3.3 7 1.7 7 4.4 0 1.4-1.5 2.4-3.6 2.4-1.6 0-3-.6-3.7-1.7"],
  star: ["m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.7l-5.4 2.9 1.1-6L3.2 9.4l6.1-.8Z"],
  gift: ["M4 11h16v9H4Z", "M3 7h18v4H3Z", "M12 7v13", "M12 7a3 3 0 1 1 3-3c0 2-3 3-3 3ZM12 7a3 3 0 1 0-3-3c0 2 3 3 3 3Z"],
  crown: ["m4 18-1.5-9L8 13l4-7 4 7 5.5-4L20 18Z", "M4.5 21h15"],
  lock: ["M6 11h12v10H6Z", "M9 11V8a3 3 0 0 1 6 0v3", "M12 15v2.5"],
  pin: ["M12 21s-6.5-5.3-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.7 12 21 12 21Z", "M12 13a2.6 2.6 0 1 0 0-5.2A2.6 2.6 0 0 0 12 13Z"],
  check: ["m4.5 12.5 5 5 10-11"],
  x: ["M6 6l12 12M18 6 6 18"],
  gear: ["M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", "M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"],
  home: ["m4 11 8-7 8 7", "M6 9.5V20h12V9.5", "M10 20v-5h4v5"],
  snow: ["M12 2v20M4 6l16 12M20 6 4 18", "M12 2l-2.5 2.5M12 2l2.5 2.5M12 22l-2.5-2.5M12 22l2.5-2.5"],
  flame: ["M12 3s5.5 4.6 5.5 10a5.5 5.5 0 0 1-11 0C6.5 9.5 9 7 10 5c.8 1.6 2 2.4 2 2.4C11.6 5.4 12 3 12 3Z"],
  leaf: ["M5 19C5 10 11 4.5 20 4c.5 9-5 15-14 15", "M5 19c3-6 7-9.5 11-11.5"],
  fish: ["M3 12c3-4.5 7-7 11-7 3 0 5.5 1.6 7 3.5-1 1-1.6 2.2-1.6 3.5S20 14.5 21 15.5C19.5 17.4 17 19 14 19c-4 0-8-2.5-11-7Z", "M7.5 10.5h.01"],
  pick: ["M4 6c5-3 11-3 16 0-4.5-.8-7-.5-9.5 1L12 12l-1.5-5C8 5.5 5.5 5.2 4 6Z", "m11 11-5.5 9.5"],
  axe: ["M13 4c3.5.5 6 3 6.5 6.5L15 12l-3.5-3.5Z", "m11.5 8.5-7 11"],
  compass: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "m15.5 8.5-2 5-5 2 2-5Z"],
  gem: ["M7 4h10l3.5 5L12 20 3.5 9Z", "M3.5 9h17M9.5 4 8 9l4 11M14.5 4 16 9l-4 11"],
  food: ["M5 11h14a7 7 0 0 1-14 0Z", "M4 11h16", "M9 7c0-1.5 1.5-1.5 1.5-3M13.5 7c0-1.5 1.5-1.5 1.5-3"],
  key: ["M14.5 14.5a5 5 0 1 1 3.2-3.2L21 14.5V18h-3.5v-3.5h-3Z", "M11 11l2 2"],
  castle: ["M5 21V9l-1.5-4h4L9 9h6l1.5-4h4L19 9v12Z", "M10 21v-5a2 2 0 0 1 4 0v5", "M12 5V2.5h3.5L14 4l1.5 1.5H12"],
  mail: ["M3.5 6h17v12h-17Z", "m4 7 8 6 8-6"],
  mute: ["M4 10v4h3.5L12 18V6l-4.5 4Z", "m16 9.5 5 5M21 9.5l-5 5"],
  block: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "m6 6 12 12"],
  flag: ["M6 21V4", "M6 5c4-2 7 2 12 0v8c-5 2-8-2-12 0"],
  search: ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z", "m16 16 5 5"],
  bank: ["m3 9 9-6 9 6", "M5 10v8M10 10v8M14.5 10v8M19 10v8", "M3.5 21h17M4 9h16"],
  scale: ["M12 4v16M6 20h12", "M12 6 5 7.5M12 6l7 1.5", "m5 7.5-2.5 5a3.6 3.6 0 0 0 5 0Z", "m19 7.5-2.5 5a3.6 3.6 0 0 0 5 0Z"],
  sparkle: ["M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z", "M19 15.5l.9 2.6 2.6.9-2.6.9L19 22.5l-.9-2.6-2.6-.9 2.6-.9Z"],
  calendar: ["M4 6h16v14H4Z", "M4 10h16M8.5 3.5V7M15.5 3.5V7"],
  clock: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 7v5l3.5 2"],
  target: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Z", "M12 12h.01"],
  book: ["M5 4h13a1 1 0 0 1 1 1v15H6a2 2 0 0 1-2-2Z", "M4 18a2 2 0 0 1 2-2h13"],
  user: ["M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Z", "M4.5 21c.8-4 3.8-6 7.5-6s6.7 2 7.5 6"],
  logout: ["M14 4h5v16h-5", "m10 8-4 4 4 4M6 12h10"],
  volume: ["M4 10v4h3.5L12 18V6l-4.5 4Z", "M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10"],
  plus: ["M12 5v14M5 12h14"],
  refresh: ["M20 12a8 8 0 1 1-2.3-5.6", "M20 3.5V8h-4.5"],
  download: ["M12 4v11M7 11l5 5 5-5", "M4.5 20h15"],
  pencil: ["m15 5 4 4L8.5 19.5 4 21l1.5-4.5Z"],
  trash: ["M4.5 6.5h15M9.5 6V4h5v2M6.5 6.5l1 14h9l1-14M10 10.5v6M14 10.5v6"],
  eye: ["M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"],
  globe: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M3.5 9.5h17M3.5 14.5h17M12 3c2.5 2.6 3.8 5.6 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z"],
  ticket: ["M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2.5a2.5 2.5 0 0 0 0 5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2.5a2.5 2.5 0 0 0 0-5Z", "M13.5 8v2M13.5 12v2M13.5 16v2"],
  bug: ["M9 8a3 3 0 0 1 6 0v8a3 3 0 0 1-6 0Z", "M12 8v10M9 11H4.5M9 15H5M15 11h4.5M15 15h4M10 5 7.5 2.5M14 5l2.5-2.5"],
  medal: ["M12 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11Z", "m9 13.5-1.8 7L12 18l4.8 2.5-1.8-7", "m12 6.5 1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2L8.8 8.8 11 8.5Z"],
  sleigh: ["M4 16h13l2.5-5h-4", "M6 16l-1.5 3.5h15", "M8 11V7h6l1.5 4"],
  wrench: ["M14.5 6.5a4.5 4.5 0 0 1 5.8-4.3l-3 3 1 2.8 2.8 1a4.5 4.5 0 0 1-5.6 4.7L7 22.2a2.1 2.1 0 0 1-3-3l8.5-8.5a4.5 4.5 0 0 1 2-4.2Z"],
  snowball: ["M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z", "M8.5 8.5h.01M15 7h.01M10 14.5h.01M16 13h.01"],
  skull: ["M6 15V10a6 6 0 0 1 12 0v5l-2 1v3.5h-8V16Z", "M9.5 12.5h.01M14.5 12.5h.01M12 15.5v2"],
  paw: ["M7 10.5a2 2.6 0 1 0 .1 0M12 8.5a2.2 2.8 0 1 0 .1 0M17 10.5a2 2.6 0 1 0 .1 0", "M12 13c3.2 0 5.5 2.3 5.5 4.7 0 1.8-1.5 3-3.4 2.5-1.3-.3-2.9-.3-4.2 0-1.9.5-3.4-.7-3.4-2.5C6.5 15.3 8.8 13 12 13Z"],
  shirt: ["m8.5 4-5 3.5L5.5 11 8 10v10h8V10l2.5 1 2-3.5-5-3.5a3.6 3.6 0 0 1-7 0Z"],
  bow: ["M12 12 5 7.5A2.8 2.8 0 1 0 5 16.5Z", "m12 12 7-4.5a2.8 2.8 0 1 1 0 9Z", "M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"],
  train: ["M6 4h12v10H6Z", "M6 10h12M9 17.5 7 21M15 17.5l2 3.5", "M9 7.5h.01M15 7.5h.01"],
  bear: ["M7.5 7A2.5 2.5 0 1 1 10 4.6M16.5 7A2.5 2.5 0 1 0 14 4.6", "M12 20a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z", "M9.5 11.5h.01M14.5 11.5h.01M10.5 15.5a2 1.6 0 0 0 3 0"],
  carrot: ["M15 9c2.5 2.5 1 7-6.5 12.5-1 .7-2.5-.8-1.8-1.8C12.2 12.2 12.5 6.5 15 9Z", "M15 9c-.5-2.5 1-5 3.5-6-.3 2.3-1.5 4.3-3.5 6ZM15 9c-2.5-.5-5 .8-6.5 3 2.3.2 4.5-.8 6.5-3Z"],
  pumpkin: ["M12 8c1-2 2.5-3 4.5-3-.5 1.8-1.8 3-3.5 3.5", "M12 21a6.5 7 0 1 0 0-14 6.5 7 0 0 0 0 14Z", "M8.5 8.5C7 11 7 17 8.5 19.5M15.5 8.5C17 11 17 17 15.5 19.5"],
  berry: ["M9 13a4.5 4.5 0 1 0 .1 0M15.5 15.5a4 4 0 1 0 .1 0", "M11 9c1-3 3.5-5 7-5.5-.3 3.3-2.3 5.8-5.5 6.5"],
  wood: ["M5 19a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z", "M5 12l10-8 4 4-10.5 8.5", "M5 15.5a1.6 1.6 0 1 0 0 .1"],
  ore: ["m5 16 3-9 7-3 4 6-3 9-8 1Z", "m8 7 3 5 5-2M11 12l-1 8"],
  cape: ["M8 4c2.5 1.5 5.5 1.5 8 0l2 15c-4-2-8-2-12 0Z", "M8 4a4.5 4.5 0 0 0 8 0"],
  halo: ["M12 8a7 2.6 0 1 0 0 .1", "M7 21c.8-4.5 2.6-7 5-7s4.2 2.5 5 7"],
  wreath: ["M12 21a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z", "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Z", "m10 3.5 2 2 2-2"],
  rink: ["M4 18h16M6 18a6 6 0 0 1 12 0", "M12 6v3M9.5 8h5"],
  dragon: ["M5 19c4 1 8-.5 10-4l4-7-3 .5L14.5 4 13 8C9.5 7 6 9 5 12.5L3 11l1 4.5C3.5 17 4 18.5 5 19Z", "M14 12.5h.01M8 16c1.5.8 3.5.8 5 0"],
  ghost: ["M6 20V11a6 6 0 0 1 12 0v9l-3-2.5L12 20l-3-2.5Z", "M9.5 11.5h.01M14.5 11.5h.01"],
  wolf: ["m5 4 3.5 2.5L12 5l3.5 1.5L19 4l-1 6-3 7h-6L6 10Z", "M9.5 11.5h.01M14.5 11.5h.01M12 17v-2.5"],
  bat: ["M12 9c-2-3-6-4.5-9.5-3.5C4 8 4.5 10 6 11c-.8 1.2-1 2.8-.5 4.5C7.5 14 10 13.5 12 14c2-.5 4.5 0 6.5 1.5.5-1.7.3-3.3-.5-4.5 1.5-1 2-3 3.5-5.5C18 4.5 14 6 12 9Z", "M10.5 11h.01M13.5 11h.01"],
  golem: ["M7 21v-6l-2.5-3L7 5h10l2.5 7L17 15v6", "M7 15h10M10 9.5h.01M14 9.5h.01"],
  sprite: ["M12 20a4.5 5.5 0 1 0 0-11 4.5 5.5 0 0 0 0 11Z", "M8 7C5.5 4.5 3 4 2 4.5c.5 3 2.5 5 5.5 5.5M16 7c2.5-2.5 5-3 6-2.5-.5 3-2.5 5-5.5 5.5"],
  imp: ["M7 5 4.5 2.5M17 5l2.5-2.5", "M12 20a6.5 7 0 1 0 0-14 6.5 7 0 0 0 0 14Z", "M9.5 12h.01M14.5 12h.01M9.5 16c1.6 1.2 3.4 1.2 5 0"],
  snowman: ["M12 10a3.8 3.8 0 1 0 0-7.6A3.8 3.8 0 0 0 12 10Z", "M12 21a6 5.5 0 1 0 0-11 6 5.5 0 0 0 0 11Z", "M10.8 6.2h.01M13.2 6.2h.01M8 13 4 11M16 13l4-2"],
  nutcracker: ["M8 4h8v4H8Z", "M9 8v5h6V8M10.5 13v3h3v-3", "M8 21v-5h8v5M12 16v5"],
  knight: ["M7 21V11a5 5 0 0 1 10 0v10", "M7 15h10M10.5 11.5h.01M13.5 11.5h.01M12 6V3"],
  queen: ["m4 17-1-8.5L8.5 12 12 5l3.5 7L21 8.5 20 17Z", "M5 20.5h14"],
  penguin: ["M12 21a6 8.5 0 1 0 0-17 6 8.5 0 0 0 0 17Z", "M8.5 21c.7-5 1.8-8 3.5-8s2.8 3 3.5 8", "M10 8h.01M14 8h.01M11 10.5h2l-1 1.3Z"],
  fox: ["m5 3.5 4 3L12 5l3 1.5 4-3-1 7L12 20 6 10.5Z", "M9.5 11h.01M14.5 11h.01M11 15.5h2l-1 1.5Z"],
  owl: ["M7 5 5 3M17 5l2-2", "M12 21a7 8.5 0 1 0 0-17 7 8.5 0 0 0 0 17Z", "M9.5 10a1.8 1.8 0 1 0 .1 0M14.5 10a1.8 1.8 0 1 0 .1 0M11 13.5h2l-1 1.5Z"],
  cat: ["m6.5 8-1-4.5L10 6M17.5 8l1-4.5L14 6", "M12 20a7 6.5 0 1 0 0-13 7 6.5 0 0 0 0 13Z", "M9.5 12.5h.01M14.5 12.5h.01M10.5 16c1 .8 2 .8 3 0"],
  reindeer: ["M8 6C6 4.5 5.5 2.5 6 1M8 6c-2 .3-3.5-.5-4.5-2M16 6c2-1.5 2.5-3.5 2-5M16 6c2 .3 3.5-.5 4.5-2", "M12 21a5.5 7.5 0 1 0 0-15 5.5 7.5 0 0 0 0 15Z", "M10 12h.01M14 12h.01M10.5 17.5a1.8 1.4 0 0 0 3 0"],
  present: ["M4 11h16v9H4Z", "M3 7h18v4H3Z", "M12 7v13"],
  bauble: ["M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z", "M10 6.5V4h4v2.5M12 4V2.5", "M9 11.5c.5-1.5 1.8-2.5 3.5-2.8"],
  chair: ["M7 4v9M7 13h10v7M7 17h10M17 13V9"],
  candy: ["M15 3a4.5 4.5 0 0 1 4.5 4.5c0 1-.3 1.9-.9 2.6L8 20.7a2.1 2.1 0 0 1-3-3L15.6 7.1", "m13.5 5.5 3 3M10 10l3 3"],
  anvil: ["M4 9h13l3-2.5c.3 2.8-1.2 5-4 5.5h-3v4h3v4H8v-4h3v-4H6.5A2.5 2.5 0 0 1 4 9Z"],
  pot: ["M5 10h14l-1.2 9a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8Z", "M3.5 10h17M9 6.5c0-1.6 1.5-1.6 1.5-3.2M13.5 6.5c0-1.6 1.5-1.6 1.5-3.2"],
  sprout: ["M12 21v-8", "M12 13C12 9.5 9.5 7 5.5 6.5 6 10.5 8.5 13 12 13ZM12 11c0-3.5 2.5-6 6.5-6.5C18 8.5 15.5 11 12 11Z"],
  bell: ["M6 16v-5a6 6 0 0 1 12 0v5l1.5 3h-15Z", "M10.5 21a1.8 1.8 0 0 0 3 0"],
  door: ["M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17", "M4 21h16M15 12h.01"],
  dice: ["M5 4h14v16H5Z", "M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01"],
  hourglass: ["M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"],
  lantern: ["M9 3h6M10 3v3h4V3", "M8 8h8l1 11H7Z", "M12 16a2.8 3.2 0 1 0 0-6.4A2.8 3.2 0 0 0 12 16Z"],
  mountain: ["m3 19 6.5-11L13 13l2.5-4L21 19Z", "m9.5 8 1.8 2.2L13 13"],
};

const ALIASES: Record<string, string> = {
  character: "user", equipment: "shield", dungeon: "key", boss: "dragon",
  market: "scale", cosmetic: "bow", achievement: "medal", event: "tree",
  leaderboard: "trophy", skill: "chart", quest: "scroll", inventory: "bag",
  workshop: "hammer", arena: "snowball", friends: "people", party: "tree",
  guild: "castle", settings: "gear", online: "check", offline: "x",
  warn: "flag", info: "sparkle", chevron: "check", pinFill: "pin",
  target2: "target", scale2: "scale", egg: "bauble",
};

export function Icon({ name, size = 20, className = "", style }: {
  name: IconName | string; size?: number; className?: string; style?: CSSProperties;
}) {
  const key = ALIASES[name] ?? name;
  const paths = PATHS[key] ?? PATHS.sparkle ?? [];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"
      className={className} style={style} aria-hidden focusable="false">
      {paths.map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}

export function Coin({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full border border-amber-200/80 bg-gradient-to-b from-[#ffe9a8] to-[#d99a16] font-black text-[#5a3a05] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(8, size * 0.55) }} aria-hidden>S</span>
  );
}

const SKILL_GLYPH: Record<string, IconName> = {
  woodcutting: "axe", mining: "pick", fishing: "fish", cooking: "pot",
  crafting: "hammer", farming: "sprout", combat: "sword", smithing: "anvil",
  exploration: "compass",
};
export function SkillIcon({ skill, size = 20, className = "" }: { skill: string; size?: number; className?: string }) {
  return <Icon name={SKILL_GLYPH[skill] ?? "star"} size={size} className={className} />;
}

const PET_GLYPH: Record<string, IconName> = {
  penguin: "penguin", fox: "fox", reindeer: "reindeer", owl: "owl", cat: "cat", none: "sparkle",
};
export function PetIcon({ pet, size = 20, className = "" }: { pet: string; size?: number; className?: string }) {
  return <Icon name={PET_GLYPH[pet] ?? "paw"} size={size} className={className} />;
}

/** Map any catalog entry to a consistent interface glyph by id/name/kind. */
export function catalogGlyph(id: string, name = "", kind = ""): IconName {
  const s = `${id} ${name} ${kind}`.toLowerCase();
  const has = (...words: string[]) => words.some((w) => s.includes(w));
  if (has("dragon", "wyrm")) return "dragon";
  if (has("wraith", "ghost")) return "ghost";
  if (has("wolf")) return "wolf";
  if (has("bat")) return "bat";
  if (has("golem")) return "golem";
  if (has("sprite")) return "sprite";
  if (has("imp")) return "imp";
  if (has("snowman", "snowball")) return "snowman";
  if (has("nutcracker")) return "nutcracker";
  if (has("knight", "guard", "warrior", "warden", "champion")) return "knight";
  if (has("queen", "royal", "crown")) return "crown";
  if (has("penguin")) return "penguin";
  if (has("fox")) return "fox";
  if (has("owl")) return "owl";
  if (has("cat")) return "cat";
  if (has("reindeer", "mount", "sleigh")) return "reindeer";
  if (has("present", "gift")) return "gift";
  if (has("decoration", "bauble", "ornament", "wreath")) return "bauble";
  if (has("train")) return "train";
  if (has("bear", "plush")) return "bear";
  if (has("chair", "furniture", "housing", "house")) return "chair";
  if (has("candy")) return "candy";
  if (has("blade", "sword", "weapon")) return "sword";
  if (has("pick", "ore", "mining", "mine", "iron", "silver", "gold_ore")) return "pick";
  if (has("axe", "wood", "timber", "pine", "forest", "tree")) return "tree";
  if (has("gem", "crystal", "ice_gem", "aurora", "star_shard", "shard")) return "gem";
  if (has("fish", "koi", "trout", "fishing", "dock")) return "fish";
  if (has("carrot", "farm")) return "carrot";
  if (has("pumpkin")) return "pumpkin";
  if (has("berr")) return "berry";
  if (has("gingerbread", "pie", "feast", "cocoa", "food", "cookie")) return "food";
  if (has("cape", "suit", "outfit", "armor", "armour", "robe")) return "shirt";
  if (has("scale", "trophy", "medal", "arena")) return "trophy";
  if (has("coin")) return "coin";
  if (has("star", "halo")) return "star";
  if (has("bow", "ribbon", "cosmetic", "bundle")) return "bow";
  if (has("rink", "ice", "frost", "snow", "winter")) return "snow";
  if (has("bank", "vault")) return "bank";
  if (has("market", "shop", "merchant")) return "shop";
  if (has("guild", "castle", "fortress", "kingdom")) return "castle";
  if (has("quest", "scroll")) return "scroll";
  if (has("workshop", "factory", "atelier", "craft", "toy")) return "hammer";
  if (has("delivery", "expedition", "map", "explore", "glen", "hidden")) return "compass";
  if (has("dungeon", "key")) return "key";
  if (has("trial", "clock", "time")) return "clock";
  if (has("daily", "calendar", "twelve", "day")) return "calendar";
  if (has("event", "festival", "christmas", "season")) return "tree";
  if (has("santa")) return "gift";
  if (has("elf")) return "sparkle";
  if (has("pet")) return "paw";
  return "sparkle";
}

export function CatalogIcon({ id, name = "", kind = "", size = 22, className = "" }: {
  id: string; name?: string; kind?: string; size?: number; className?: string;
}) {
  return <Icon name={catalogGlyph(id, name, kind)} size={size} className={className} />;
}
