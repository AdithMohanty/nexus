import { redirect } from "next/navigation";

/** The app starts on the Projects screen. */
export default function Home() {
  redirect("/app");
}
