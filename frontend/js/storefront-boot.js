const storefrontPage = document.body.dataset.storefrontPage;

if (storefrontPage && Storefront[storefrontPage]) {
  Storefront[storefrontPage]().catch((error) => {
    toast(error.message);
  });
}
