import { createClient } from
"https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://qriwesuoncmhgbbbvgrr.supabase.co/rest/v1/";
const SUPABASE_KEY = "sb_publishable_XRA3RuCQw5VVvm9ers38YQ_vpOJHUXC";

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_KEY,
  {
    realtime: {
      params: {
        eventsPerSecond: 15
      }
    }
  }
);
