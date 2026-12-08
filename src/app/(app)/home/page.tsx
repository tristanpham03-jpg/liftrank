import { redirect } from "next/navigation";

/**
 * Home is the Progress page (shown as Home in the tab bar). Old links, bookmarks and home-screen
 * apps installed when the start page was /home (iOS keeps that address) land there.
 */
export default function HomePage() {
  redirect("/progress");
}
