// Стандартні категорії каталогу (створюються в БД, якщо колекція порожня)
const DEFAULT_CATEGORIES = [
    { name: 'Вишиті картини', slug: 'vyshyti-kartyny', order: 1 },
    { name: 'Авторський одяг', slug: 'avtorskyi-odiah', order: 2 },
    { name: 'Шопери та сумки', slug: 'shopery-ta-sumky', order: 3 },
    { name: 'Вишиті прикраси', slug: 'vyshyti-prykrasy', order: 4 },
    { name: 'Текстиль для дому', slug: 'tekstyl-dlia-domu', order: 5 },
    { name: 'Закладки для книг', slug: 'zakladky-dlia-knyh', order: 6 }
];

module.exports = { DEFAULT_CATEGORIES };
