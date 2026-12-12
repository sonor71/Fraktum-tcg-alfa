export const SERVER_ECONOMY_ENABLED = import.meta.env.VITE_SERVER_ECONOMY === "true";
export const LOCAL_ECONOMY_ENABLED = !SERVER_ECONOMY_ENABLED && import.meta.env.DEV && (
  import.meta.env.MODE === "test" ||
  import.meta.env.VITE_ALLOW_LOCAL_ECONOMY === "true"
);
