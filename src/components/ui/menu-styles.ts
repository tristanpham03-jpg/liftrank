/*
 * One look for every dropdown menu. Rows are 44 px (thumb-sized, Fitts), related actions sit in
 * groups split by a hairline (fewer things to scan at once, Hick), and the menu grows out of the
 * button that opened it. While one is open the page behind it steps back (globals.css).
 */
export const menuContent =
  "menu-pop z-50 min-w-52 rounded-[14px] border border-white/10 bg-menu/95 p-1 shadow-[0_18px_50px_-12px_rgba(0,0,0,0.6)] backdrop-blur-xl";
export const menuItem =
  "flex min-h-11 cursor-pointer items-center rounded-[10px] px-3 text-[15px] outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-white/[0.07]";
export const menuDanger = `${menuItem} text-danger`;
export const menuSeparator = "mx-2 my-1 h-px bg-white/10";
