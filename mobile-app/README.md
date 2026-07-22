# Habesha Hub Mobile App

Cross-platform Expo mobile app for the existing Habesha Hub Express API.

This app does not create a backend, database, or admin dashboard. It consumes the existing deployed API.

## Features

- Home screen
- Categories screen
- Products screen
- Product detail screen
- Product search
- Category filter
- Cloudinary product images
- Product variant selection
- Local cart persistence with AsyncStorage
- Add to cart, update quantity, remove cart items
- Submit cart to the existing backend
- Display generated order reference after submission
- Contact screen with phone numbers and social links from `/api/site`
- Loading states, error states, and toast messages

## Setup

```powershell
cd C:\china-import-ethiopia\mobile-app
npm install
Copy-Item .env.example .env
```

Set your Render backend URL in `.env`:

```env
EXPO_PUBLIC_API_BASE_URL=https://your-current-render-backend.onrender.com
```

Do not include a trailing slash.

After changing `.env`, restart Expo with a cleared Metro cache:

```powershell
npx expo start -c
```

In development, the app prints the loaded API base URL in the Expo console. It should say:

```text
Habesha Hub API base URL: <the value from mobile-app/.env>
```

## Run With Expo

```powershell
npm start
```

Then:

- Press `a` for Android emulator/device
- Press `i` for iOS simulator on macOS
- Scan the QR code with Expo Go on a physical device

## API Endpoints Used

- `GET /api/site`
- `GET /api/categories`
- `GET /api/products`
- `GET /api/products/:id`
- `POST /api/carts`

## Notes

- Admin remains on the website only.
- Product data is never hardcoded.
- Cart data is stored locally until submission.
- The submitted cart uses the same backend cart flow as the website.
