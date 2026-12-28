import { Redirect } from "expo-router";

import { IS_PRO } from "../api";
import { useSession } from "../session";

export default function Start() {
  const { studio } = useSession();
  return <Redirect href={!IS_PRO ? "/artists" : studio ? "/today" : "/login"} />;
}
