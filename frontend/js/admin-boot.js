const adminPage = document.body.dataset.adminPage;

if (adminPage && Admin[adminPage]) {
  Admin.withPageLoading("Loading...", () => Admin[adminPage]()).catch((error) => {
    alert(error.message);
  });
}
