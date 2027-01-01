const DEVICE_KEY = "push-device";

/** What this device remembers about push, since the browser doesn't know who it belongs to or why it's gone */
type PushDevice = {
   /** Who last turned push on or off here */
   userId: string;
   /** Null if they turned it off */
   endpoint: string | null;
};

export const savePushDevice = (device: PushDevice) => localStorage.setItem(DEVICE_KEY, JSON.stringify(device));

export const getPushDevice = () => JSON.parse(localStorage.getItem(DEVICE_KEY) ?? "null") as PushDevice | null;

type Params = {
   userId: string;
   /** What the browser has. Null if it has nothing */
   browserEndpoint: string | null;
   /** The user's devices with push, according to the server */
   serverEndpoints: string[];
   /** Null if push was never on here, or was last on before devices remembered it */
   device: PushDevice | null;
};

/**
 * Finds out if push has stopped working for the user on this device. The browser can keep a subscription that the
 * server has removed because it no longer works, or drop one without telling anyone.
 * @returns the endpoint that was lost, or null if push isn't lost
 */
export const getLostEndpoint = ({ userId, browserEndpoint, serverEndpoints, device }: Params) => {
   if (browserEndpoint && serverEndpoints.includes(browserEndpoint)) return null;
   // The browser's subscription belongs to someone else who uses it
   if (device && device.userId !== userId) return null;
   const endpoint = device ? device.endpoint : browserEndpoint;
   return endpoint && !serverEndpoints.includes(endpoint) ? endpoint : null;
};
