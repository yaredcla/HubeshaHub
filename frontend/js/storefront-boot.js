const storefrontPage = document.body.dataset.storefrontPage;

if (storefrontPage && Storefront[storefrontPage]) {
  withPageLoading("Loading...", () => Storefront[storefrontPage]()).catch((error) => {
    toast(error.message, "error");
  });
}
