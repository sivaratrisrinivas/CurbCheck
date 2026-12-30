import Grader from "./grader";
import { itemsFrom } from "./items";

export const metadata = { title: "Grade the verdicts" };
export default function Grade() {
  return <Grader items={itemsFrom("new-ads", "form3-ads-opus")} name="grades-new-ads" />;
}
