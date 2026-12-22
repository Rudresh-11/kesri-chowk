/** Full-screen message for staff pages: not on staff, wrong role, load failure. */
export default function StaffNotice({
  title,
  children,
  signedInAs,
}: {
  title: string;
  children: React.ReactNode;
  signedInAs?: string | null;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-16">
      <p className="display text-2xl text-kesar">Kesari Chowk</p>
      <h1 className="display mt-8 text-4xl">{title}</h1>
      <p className="mt-4 text-lg leading-relaxed text-lime-dim">{children}</p>
      {signedInAs !== undefined && (
        <form action="/auth/signout" method="post" className="mt-8 flex items-center gap-4">
          <button className="h-12 rounded-full border border-lime/30 px-6 font-semibold hover:border-kesar focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kesar">
            Sign out
          </button>
          {signedInAs && <span className="text-sm text-lime-dim">Signed in as {signedInAs}</span>}
        </form>
      )}
    </main>
  );
}
