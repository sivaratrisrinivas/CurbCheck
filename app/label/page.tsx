import Grader from "../grade/grader";
import { itemsFrom } from "../grade/items";

/** The first 40 cases, the ones the judge is measured on. */
export default function Label() {
  return <Grader items={itemsFrom("cases", "outputs")} name="labels" />;
}
