const axios = require('axios');

const AVAILABLE_CURRENCIES = ['UAH', 'EUR', 'USD'];
const EXCHANGE_RATES = { UAH: 1, USD: 1 / 41.0, EUR: 1 / 46.8 };
const CURRENCY_SYMBOLS = { UAH: '₴', USD: '$', EUR: '€' };
let currentRates = { ...EXCHANGE_RATES };

function getRates() {
    return currentRates;
}

async function fetchAndUpdateRates() {
    try {
        const response = await axios.get('https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json');
        const nbuRates = response.data;
        const usdRate = nbuRates.find(rate => rate.cc === 'USD')?.rate;
        const eurRate = nbuRates.find(rate => rate.cc === 'EUR')?.rate;
        if (usdRate && eurRate) {
            currentRates = { UAH: 1, USD: 1 / usdRate, EUR: 1 / eurRate };
        }
    } catch (error) {
        console.error('[ERROR] Помилка отримання курсів валют:', error.message);
    }
}

function startCurrencyUpdates() {
    fetchAndUpdateRates();
    setInterval(fetchAndUpdateRates, 6 * 60 * 60 * 1000);
}

// «2 000 ₴», «17,07 $»: розряди через пробіл, копійки — лише якщо вони є
function formatAmount(value) {
    const rounded = Math.round((Number(value) || 0) * 100) / 100;
    const digits = Number.isInteger(rounded) ? 0 : 2;
    return rounded.toLocaleString('uk-UA', { minimumFractionDigits: digits, maximumFractionDigits: 2 });
}

function formatPrice(amountUAH, targetCurrency, rates, symbols) {
    const baseAmount = typeof amountUAH === 'number' ? amountUAH : 0;
    const currency = (targetCurrency && rates?.[targetCurrency]) ? targetCurrency : 'UAH';
    const rate = rates?.[currency] ?? 1;
    const symbol = symbols?.[currency] ?? '₴';

    const formattedAmount = formatAmount(baseAmount * rate);

    return currency === 'UAH' ? `${formattedAmount} ${symbol}` : `${symbol}${formattedAmount}`;
}

module.exports = {
    AVAILABLE_CURRENCIES,
    EXCHANGE_RATES,
    CURRENCY_SYMBOLS,
    getRates,
    startCurrencyUpdates,
    formatPrice,
    formatAmount
};
