import { redirect } from "next/navigation";
import { LEX_AREAS } from "@/components/leadership-excellence/lex-navigation";

// No overview page: opening the module lands on the first area instead of a blank page.
export default function Page() {
  redirect(LEX_AREAS[0].href);
}
