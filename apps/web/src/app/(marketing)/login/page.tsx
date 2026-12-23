import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") ? next : "/marketplace";

  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (raw && verifySessionToken(raw)) {
    redirect(safeNext);
  }

  const githubAuthHref = `/api/auth/github?next=${encodeURIComponent(safeNext)}`;

  return (
    <section className="dh-signcard">
      <div className="dh-signcard-card">
        <div className="dh-signcard-top" aria-hidden="true" />
        <div className="dh-signcard-body">
          <h1>Sign in to Shared Singularity</h1>
          <p>
            Connect your GitHub account to claim opt-in issues or register your
            repositories. No AI provider credentials are ever uploaded.
          </p>
          <a href={githubAuthHref} className="dh-signcard-btn">
            Continue with GitHub
          </a>
        </div>
      </div>
    </section>
  );
}
