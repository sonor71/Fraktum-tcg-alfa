export const screens = {
  home: { title: "Главная", path: "/" },
  arena: { title: "Арена", path: "/play" },
  profile: { title: "Профиль", path: "/profile" },
  inventory: { title: "Инвентарь", path: "/inventory" },
  collection: { title: "Коллекция", path: "/collection" },
  deck: { title: "Редактор колод", path: "/deck" },
  pass: { title: "FRAKTUM PASS", path: "/pass" },
  market: { title: "Маркет", path: "/market" },
  shop: { title: "Магазин", path: "/shop" },
  settings: { title: "Настройки", path: "/settings" },
  pack: { title: "Открытие паков", path: "/pack" },
} as const;

export type Screen = keyof typeof screens;
export function isScreen(key: string): key is Screen {
  return Object.hasOwn(screens, key);
}

export const screenElements: Record<Exclude<Screen, "home">, Record<string, string>> = {
  arena: { header: "Заголовок арены", practice: "Тренировка", online: "Онлайн-дуэль", triad: "Триада против ИИ", friends: "Приватная Триада" },
  profile: { hero: "Паспорт игрока", tabs: "Вкладки профиля", identity: "Настройки игрока", appearance: "Оформление", showcase: "Витрина", achievements: "Достижения", public: "Карточка игрока" },
  inventory: { header: "Заголовок и переходы", tabs: "Вкладки", filters: "Поиск и фильтры", cards: "Карты", craft: "Крафт", items: "Паки и предметы", "inventory-cosmetics": "Косметика" },
  collection: { header: "Заголовок", filters: "Фильтры", cards: "Каталог карт", details: "Сведения о карте" },
  deck: { loadout: "Персонаж", boosts: "Усиления", actions: "Управление колодой", pool: "Доступные карты", slots: "Слоты колоды", will: "Очки Воли" },
  pass: { header: "Заголовок и баланс", progress: "Прогресс", rail: "Линия наград", reward: "Описание награды", discs: "Пластинки" },
  market: { header: "Заголовок", stats: "Статистика", tabs: "Вкладки", catalog: "Каталог", purchase: "Покупка", inventory: "Карты для продажи", listing: "Создание аукциона", auctions: "Мои аукционы" },
  shop: { header: "Баланс и переходы", packs: "Каталог паков", "ui-cosmetics-shop": "Косметическая витрина" },
  settings: { header: "Заголовок", options: "Настройки игры" },
  pack: { brand: "Название пака", progress: "Счётчик карт", exit: "Кнопка выхода", pack: "Бустер", cards: "Закрытые карты", card: "Показ карты", caption: "Подпись вскрытия", summary: "Итоги", actions: "Кнопки после открытия", notice: "Сообщение о недоступном паке" },
};

export const packStages = {
  live: "Интерактивная анимация", sealed: "Закрытый пак", opening: "Вскрытие",
  cards: "Выбор карты", reveal: "Показ карты", summary: "Итоги", notice: "Пак недоступен",
} as const;
export type PackStage = keyof typeof packStages;

