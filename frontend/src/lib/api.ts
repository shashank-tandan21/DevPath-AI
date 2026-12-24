/** Like fetch, but goes to the sign-in page when the session has ended. */
export const api = async (path: string, init?: RequestInit): Promise<Response> => {
  const response = await fetch(path, init);
  if (response.status === 401) window.location.assign(signInPath("expired"));
  return response;
};

/** The sign-in page, which brings the person back to where they are now. */
export const signInPath = (problem?: string) => {
  const query = new URLSearchParams({ next: window.location.pathname + window.location.search });
  if (problem) query.set("problem", problem);
  return `/auth?${query}`;
};
