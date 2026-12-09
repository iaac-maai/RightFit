// Where Google sign-in brings a person back to: the page they opened, only if it is a page of this site. A path that
// starts with "//" or "/\" is read by browsers as another site, so it and anything else go to the home page.
export const returnPath = (path: string) => (path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\") ? path : "/");
