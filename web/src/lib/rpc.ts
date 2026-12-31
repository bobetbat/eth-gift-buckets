import { type Transport, createTransport, http } from "viem";

/** A blocked server often never answers, so do not wait long before asking the next one. */
const ANSWERS_WITHIN = 5_000;
/** The network's own answer, which every server would repeat. Anything else is a problem with that one server. */
const FINAL = /revert|nonce too|underpriced|insufficient funds|already known/i;

/**
 * Free servers limit how much each connection may ask, and some networks block them. This asks the next one when a
 * server fails, and stays with the one that answered: servers can be a moment apart, so it does not take turns.
 */
export function firstToAnswer(urls: readonly string[]): Transport {
  return ({ chain }) => {
    const servers = urls.map((url) => http(url)({ chain, retryCount: 0, timeout: ANSWERS_WITHIN }));
    let current = 0;
    return createTransport({
      key: "firstToAnswer",
      name: "First server to answer",
      type: "firstToAnswer",
      retryCount: 1,
      async request({ method, params }) {
        const start = current;
        let failure: unknown;
        for (let i = 0; i < servers.length; i++) {
          const at = (start + i) % servers.length;
          try {
            const answer = await servers[at].request({ method, params });
            if (i) current = at;
            return answer as never;
          } catch (error) {
            if (error instanceof Error && FINAL.test(error.message)) {
              if (i) current = at;
              throw error;
            }
            failure ??= error;
          }
        }
        throw failure;
      },
    });
  };
}
