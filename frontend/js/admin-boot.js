const adminPage = document.body.dataset.adminPage;

if (adminPage && Admin[adminPage]) {
  Admin[adminPage]().catch((error) => {
    alert(error.message);
  });
}
