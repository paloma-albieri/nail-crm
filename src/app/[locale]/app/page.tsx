import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";

export default async function AppIndex() {
  redirect(`/${await getLocale()}/app/dashboard`);
}
