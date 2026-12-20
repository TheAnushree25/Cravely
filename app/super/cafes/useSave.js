import { useState } from "react";
import { useAction } from "@/components/console/api";

// Sends a form and remembers which field the server didn't like: `at("email")` is the message
// for that field, `rest` is the message when it belongs to no field.
export default function useSave() {
  const { run, busy, error } = useAction();
  const [field, setField] = useState("");
  const save = (work) => run(async () => {
    setField("");
    try { return await work(); } catch (e) { setField(e.data?.field || ""); throw e; }
  });
  return { save, busy, error, at: (name) => (field === name ? error : ""), rest: field ? "" : error };
}
