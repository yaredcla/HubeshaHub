function isAdmin(user) {
  return user?.role === "admin" || user?.role === "super_admin";
}

function isSuperAdmin(user) {
  return user?.role === "super_admin";
}

function sellerOwnsResource(seller, resource) {
  return Boolean(seller?.id && resource?.seller_id && seller.id === resource.seller_id);
}

module.exports = { isAdmin, isSuperAdmin, sellerOwnsResource };
