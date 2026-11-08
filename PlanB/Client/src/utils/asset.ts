// Files in /public resolved against Vite's base, so the build also works from a sub-folder
export const asset = (path: string): string => import.meta.env.BASE_URL + path.replace(/^\//, '');
