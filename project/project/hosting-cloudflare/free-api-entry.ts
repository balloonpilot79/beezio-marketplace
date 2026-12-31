import { freeApi } from './free-api';
declare const Deno: { serve(handler: (request:Request)=>Promise<Response>): void };
Deno.serve(freeApi);
