# riviera-feed

YML-фид автоцентра «Ривьера-Авто» (riviera-cars.ru) для AI-консультанта B24U.

Собирается из og-метатегов карточек сайта (`build-feed.mjs`), т.к. каталожный API
сайта (`/api/cars`) закрыт (403/500). Авто-пересборка — GitHub Actions, cron каждые 6 часов.

URL фида: `https://stepanenkoviktor0110-boop.github.io/riviera-feed/riviera-feed.xml`
