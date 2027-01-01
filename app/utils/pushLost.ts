type Params = {
   /** What the browser has. Undefined until we know, or if it doesn't support push */
   browserEndpoint: string | null | undefined;
   /** The user's devices with push, according to the server */
   serverEndpoints: string[];
   /** When the user lost push on their last device */
   pushLostAt: Date | null | undefined;
};

/**
 * Finds out if push has stopped working on this device. The browser can keep a subscription that the server has removed
 * because it no longer works, also when the user has push on another device.
 * @returns an id for the loss, or null if push isn't lost
 */
export const getPushLostId = ({ browserEndpoint, serverEndpoints, pushLostAt }: Params) => {
   if (browserEndpoint === undefined) return null;
   if (browserEndpoint === null) return pushLostAt?.toISOString() ?? null;
   return serverEndpoints.includes(browserEndpoint) ? null : browserEndpoint;
};
