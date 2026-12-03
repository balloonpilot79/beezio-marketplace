import { useAuth } from "../contexts/AuthContextMultiRole";
import { useCart } from "../contexts/CartContext";
import { canAccessCJImport } from "../utils/cjImportAccess";
import { getBusinessAccountRoles, getNormalizedAccountRoles } from "../utils/accountRoles";
import BeezioHeader from "./BeezioHeader";
import FollowingBell from "./FollowingBell";
import InstallBeezio from "./InstallBeezio";

export default function GlobalHeaderBar() {
  const { user, profile, userRoles, signOut } = useAuth();
  const { getTotalItems } = useCart();
  const roles = getNormalizedAccountRoles(userRoles, profile?.primary_role, profile?.role);
  const isAdmin = roles.includes("admin") || canAccessCJImport(user?.email || profile?.email || "");
  return <BeezioHeader
    count={getTotalItems()}
    signedIn={Boolean(user)}
    accountName={profile?.full_name}
    hasBusinessAccess={Boolean(user && (isAdmin || getBusinessAccountRoles(roles).length))}
    isAdmin={isAdmin}
    signOut={signOut}
    notification={user && <FollowingBell userId={user.id} />}
    install={<InstallBeezio />}
  />;
}
