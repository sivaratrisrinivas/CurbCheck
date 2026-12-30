import { ready } from "@/lib/deps";
import Home from "./home";

export const dynamic = "force-dynamic"; // whether live checks are on is decided when the page is opened
export default function Page() {
  return <Home live={ready()} />;
}
