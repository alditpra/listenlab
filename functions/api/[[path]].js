import { handle } from '../../server/handler.js';

export function onRequest({request,env}) {
  return handle(request,env);
}
