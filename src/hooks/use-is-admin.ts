import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** UI-only hint. Real enforcement lives in database policies and admin_* functions. */
export function useIsAdmin() {
  return useQuery({
    queryKey: ["is-admin"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return false;
      const { data } = await supabase.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
      return !!data;
    },
  });
}
