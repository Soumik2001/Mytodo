import { ResetPasswordForm } from "./form";

// Opened from a one-time link: /reset-password?token=...
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  return <ResetPasswordForm token={(await searchParams).token ?? ""} />;
}
