import { z } from "zod";

// The page's content policy forbids running generated code, so schemas are built without it. Imported first,
// because each schema decides when it's built.
z.config({ jitless: true });
