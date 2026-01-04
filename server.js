const express = require('express');
const axios = require('axios');
const cors = require('cors');
const path = require('path');
const NodeCache = require('node-cache');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '.')));

// Конфигурация API-Sports.io
const API_SPORTS_KEY = process.env.API_SPORTS_KEY;
const API_BASE_URL = 'https://v3.football.api-sports.io';

if (!API_SPORTS_KEY) {
    console.error('❌ Ошибка: API_SPORTS_KEY не найден в .env файле');
    console.log('📝 Создайте файл .env с содержимым:');
    console.log('API_SPORTS_KEY=ваш_ключ_от_api_sports');
    process.exit(1);
}

// Конфигурация букмекеров
const BOOKMAKERS = {
    fonbet: { id: 8, name: 'Fonbet' },
    parimatch: { id: 9, name: 'Parimatch' },
    '1xbet': { id: 3, name: '1xBet' },
    bet365: { id: 4, name: 'Bet365' }
};

const BOOKMAKER_IDS = Object.values(BOOKMAKERS).map(b => b.id).join(',');

// Кэширование (3 минуты для коэффициентов)
const cache = new NodeCache({ 
    stdTTL: 180,
    checkperiod: 60 
});

console.log(`
╔═══════════════════════════════════════╗
║      ARBITRAGE FINDER PRO v7.0        ║
║      API-Sports Full Edition          ║
╚═══════════════════════════════════════╝

🌐 Сервер запущен: http://localhost:${PORT}
🔑 API-Sports Key: ${API_SPORTS_KEY.substring(0, 8)}... (длина: ${API_SPORTS_KEY.length})
📊 Поддерживаемые букмекеры: ${Object.values(BOOKMAKERS).map(b => b.name).join(', ')}
`);

// Функция для запросов к API-Sports
async function fetchAPISports(endpoint, params = {}, useCache = true) {
    const cacheKey = `${endpoint}:${JSON.stringify(params)}`;
    
    if (useCache) {
        const cached = cache.get(cacheKey);
        if (cached) {
            console.log(`📦 Из кэша: ${endpoint}`);
            return cached;
        }
    }
    
    try {
        console.log(`🌐 Запрос API-Sports: ${endpoint}`, Object.keys(params).length > 0 ? params : '');
        
        const response = await axios.get(`${API_BASE_URL}${endpoint}`, {
            headers: {
                'x-rapidapi-key': API_SPORTS_KEY,
                'x-rapidapi-host': 'v3.football.api-sports.io'
            },
            params: params,
            timeout: 20000
        });
        
        console.log(`✅ Успех: ${endpoint}`, response.data?.results ? `(${response.data.results} результатов)` : '');
        
        // Логируем лимиты
        if (response.headers['x-ratelimit-requests-remaining']) {
            const remaining = parseInt(response.headers['x-ratelimit-requests-remaining']);
            const limit = parseInt(response.headers['x-ratelimit-requests-limit']);
            console.log(`📊 Лимиты: ${remaining}/${limit} запросов (${((remaining/limit)*100).toFixed(1)}% осталось)`);
            
            if (remaining < 10) {
                console.warn(`⚠️  Внимание! Осталось мало запросов: ${remaining}`);
            }
        }
        
        if (useCache) {
            cache.set(cacheKey, response.data);
        }
        
        return response.data;
        
    } catch (error) {
        console.error(`❌ Ошибка API-Sports ${endpoint}:`, {
            status: error.response?.status,
            message: error.response?.data?.message || error.message,
            errors: error.response?.data?.errors
        });
        
        if (error.response?.status === 429) {
            const retryAfter = parseInt(error.response.headers['retry-after']) || 60;
            console.log(`⏳ Превышен лимит. Ждем ${retryAfter} секунд...`);
            await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
            return fetchAPISports(endpoint, params, false); // Не кэшируем повторный запрос
        }
        
        throw error;
    }
}

// ==================== ОСНОВНЫЕ РОУТЫ ====================

// Проверка здоровья API
app.get('/api/health', async (req, res) => {
    try {
        const data = await fetchAPISports('/status', {}, false);
        
        res.json({
            success: true,
            message: 'API-Sports работает корректно',
            status: data.response,
            account: {
                plan: data.response?.account?.plan || 'Free',
                requests: `${data.response?.requests?.current || 0}/${data.response?.requests?.limit_day || 100}`,
                remaining: data.response?.requests?.limit_day - data.response?.requests?.current || 100
            },
            bookmakers: Object.values(BOOKMAKERS),
            timestamp: Date.now()
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message,
            message: 'API-Sports недоступен',
            suggestion: 'Проверьте API ключ и интернет соединение'
        });
    }
});

// Основной роут для поиска вилок
app.get('/api/arbitrage', async (req, res) => {
    try {
        const { 
            minProfit = 0.5, // По умолчанию 0.5%
            leagueId = null,
            date = new Date().toISOString().split('T')[0],
            limit = 15
        } = req.query;
        
        const minProfitDecimal = parseFloat(minProfit) / 100;
        
        console.log(`\n🔍 ПОИСК ВИЛОК`);
        console.log(`   Дата: ${date}`);
        console.log(`   Минимальная прибыль: ${minProfit}%`);
        console.log(`   Букмекеры: ${Object.values(BOOKMAKERS).map(b => b.name).join(', ')}`);
        
        // Получаем матчи на указанную дату
        const fixturesParams = {
            date: date,
            timezone: 'Europe/Moscow',
            league: leagueId
        };
        
        const fixturesData = await fetchAPISports('/fixtures', fixturesParams);
        
        if (!fixturesData.response || fixturesData.response.length === 0) {
            return res.json({
                success: true,
                data: [],
                count: 0,
                timestamp: Date.now(),
                message: `На ${date} матчей не найдено`
            });
        }
        
        console.log(`📊 Найдено матчей: ${fixturesData.response.length}`);
        
        const arbitrageOpportunities = [];
        const fixturesToProcess = fixturesData.response.slice(0, parseInt(limit));
        
        let processedCount = 0;
        let foundOpportunities = 0;
        
        // Обрабатываем каждый матч
        for (const fixture of fixturesToProcess) {
            processedCount++;
            
            try {
                console.log(`\n⚽ Матч ${processedCount}/${fixturesToProcess.length}: ${fixture.teams.home.name} - ${fixture.teams.away.name}`);
                
                // Получаем коэффициенты для матча от всех букмекеров
                const oddsData = await fetchAPISports('/odds', {
                    fixture: fixture.fixture.id,
                    bookmaker: BOOKMAKER_IDS,
                    bet: '1' // Основные исходы
                });
                
                if (!oddsData.response || oddsData.response.length === 0) {
                    console.log(`   ⚠️  Нет коэффициентов`);
                    continue;
                }
                
                console.log(`   📈 Получено букмекеров: ${oddsData.response.length}`);
                
                // Извлекаем коэффициенты всех букмекеров
                const allBookmakerOdds = extractAllBookmakerOdds(oddsData.response);
                
                if (Object.keys(allBookmakerOdds).length < 2) {
                    console.log(`   ⚠️  Недостаточно букмекеров для анализа`);
                    continue;
                }
                
                // Ищем арбитражные возможности между всеми парами букмекеров
                const opportunities = findArbitrageBetweenAllBookmakers(
                    fixture,
                    allBookmakerOdds,
                    minProfitDecimal
                );
                
                if (opportunities.length > 0) {
                    arbitrageOpportunities.push(...opportunities);
                    foundOpportunities += opportunities.length;
                    console.log(`   ✅ Найдено вилок: ${opportunities.length}`);
                } else {
                    console.log(`   ℹ️  Вилок не найдено`);
                }
                
            } catch (error) {
                console.log(`   ❌ Ошибка обработки: ${error.message}`);
                continue;
            }
        }
        
        // Сортируем по прибыли
        arbitrageOpportunities.sort((a, b) => b.profit - a.profit);
        
        console.log(`\n🎯 РЕЗУЛЬТАТЫ ПОИСКА`);
        console.log(`   Обработано матчей: ${processedCount}`);
        console.log(`   Найдено вилок: ${foundOpportunities}`);
        
        res.json({
            success: true,
            data: arbitrageOpportunities,
            count: arbitrageOpportunities.length,
            processed: processedCount,
            source: 'api-sports',
            timestamp: Date.now(),
            message: arbitrageOpportunities.length > 0 
                ? `Найдено ${arbitrageOpportunities.length} вилок в ${processedCount} матчах` 
                : `Вилок не найдено. Обработано ${processedCount} матчей`
        });
        
    } catch (error) {
        console.error('❌ Критическая ошибка:', error.message);
        
        res.status(500).json({
            success: false,
            error: error.message,
            data: [],
            count: 0,
            timestamp: Date.now(),
            message: 'Ошибка при поиске вилок'
        });
    }
});

// ==================== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ====================

// Извлечение коэффициентов всех букмекеров
function extractAllBookmakerOdds(oddsResponse) {
    const allOdds = {};
    
    for (const bookmakerData of oddsResponse) {
        const bookmakerName = bookmakerData.bookmaker?.name?.toLowerCase() || '';
        const bookmakerId = bookmakerData.bookmaker?.id;
        
        // Определяем ключ букмекера
        let bookmakerKey = null;
        
        if (bookmakerName.includes('fonbet') || bookmakerId === 8) {
            bookmakerKey = 'fonbet';
        } else if (bookmakerName.includes('parimatch') || bookmakerId === 9) {
            bookmakerKey = 'parimatch';
        } else if (bookmakerName.includes('1xbet') || bookmakerId === 3) {
            bookmakerKey = '1xbet';
        } else if (bookmakerName.includes('bet365') || bookmakerId === 4) {
            bookmakerKey = 'bet365';
        }
        
        if (bookmakerKey) {
            const outcomes = extractOutcomes(bookmakerData.bets);
            if (outcomes && Object.keys(outcomes).length > 0) {
                allOdds[bookmakerKey] = {
                    id: bookmakerId,
                    name: BOOKMAKERS[bookmakerKey].name,
                    outcomes: outcomes
                };
            }
        }
    }
    
    return allOdds;
}

// Извлечение исходов из данных букмекера
function extractOutcomes(bets) {
    if (!bets || !Array.isArray(bets)) return null;
    
    // Ищем ставку на основные исходы
    const mainBet = bets.find(bet => 
        bet.name === 'Match Winner' || 
        bet.name === '1X2' ||
        bet.name?.toLowerCase().includes('winner') ||
        bet.name?.toLowerCase().includes('1x2')
    );
    
    if (!mainBet || !mainBet.values) return null;
    
    const outcomes = {};
    
    mainBet.values.forEach(value => {
        const outcomeName = (value.value || '').toLowerCase();
        const odds = parseFloat(value.odd);
        
        if (isNaN(odds) || odds <= 1) return;
        
        if (outcomeName.includes('home') || outcomeName === '1' || outcomeName === 'home win') {
            outcomes.home = odds;
        } else if (outcomeName.includes('away') || outcomeName === '2' || outcomeName === 'away win') {
            outcomes.away = odds;
        } else if (outcomeName.includes('draw') || outcomeName === 'x' || outcomeName === 'draw') {
            outcomes.draw = odds;
        }
    });
    
    return outcomes;
}

// Поиск арбитражных возможностей между всеми парами букмекеров
function findArbitrageBetweenAllBookmakers(fixture, allBookmakerOdds, minProfit) {
    const opportunities = [];
    const bookmakerKeys = Object.keys(allBookmakerOdds);
    
    // Проверяем все возможные пары букмекеров
    for (let i = 0; i < bookmakerKeys.length; i++) {
        for (let j = i + 1; j < bookmakerKeys.length; j++) {
            const bm1Key = bookmakerKeys[i];
            const bm2Key = bookmakerKeys[j];
            
            const bm1 = allBookmakerOdds[bm1Key];
            const bm2 = allBookmakerOdds[bm2Key];
            
            if (!bm1 || !bm2) continue;
            
            // Проверяем все возможные комбинации исходов
            const bmOpportunities = findArbitrageForBookmakerPair(
                fixture,
                bm1,
                bm2,
                minProfit
            );
            
            opportunities.push(...bmOpportunities);
        }
    }
    
    return opportunities;
}

// Поиск арбитража для пары букмекеров
function findArbitrageForBookmakerPair(fixture, bookmaker1, bookmaker2, minProfit) {
    const opportunities = [];
    
    const markets = [
        { name: 'П1', key: 'home' },
        { name: 'X', key: 'draw' },
        { name: 'П2', key: 'away' }
    ];
    
    markets.forEach(market => {
        const odds1 = bookmaker1.outcomes[market.key];
        const odds2 = bookmaker2.outcomes[market.key];
        
        if (odds1 && odds2) {
            const profit = calculateArbitrageProfit(odds1, odds2);
            
            if (profit > minProfit) {
                const stakes = calculateStakes(odds1, odds2, 10000);
                const teamName = getTeamName(market.key, fixture);
                
                opportunities.push({
                    eventId: fixture.fixture.id,
                    time: fixture.fixture.timestamp * 1000,
                    name: `${fixture.teams.home.name} - ${fixture.teams.away.name}`,
                    homeTeam: fixture.teams.home.name,
                    awayTeam: fixture.teams.away.name,
                    sport: 'football',
                    tournament: fixture.league.name,
                    country: fixture.league.country,
                    leagueId: fixture.league.id,
                    market: market.name,
                    marketFull: `${teamName}`,
                    bookmaker1: bookmaker1.name,
                    bookmaker1Id: bookmaker1.id,
                    odds1: odds1,
                    bookmaker2: bookmaker2.name,
                    bookmaker2Id: bookmaker2.id,
                    odds2: odds2,
                    profit: profit * 100,
                    stake1: stakes.stake1,
                    stake2: stakes.stake2,
                    totalStake: stakes.totalStake,
                    guaranteedReturn: stakes.totalReturn,
                    guaranteedProfit: stakes.profit,
                    roi: stakes.roi,
                    lastUpdated: Date.now(),
                    eventStatus: fixture.fixture.status.short,
                    fixtureDate: fixture.fixture.date,
                    venue: fixture.fixture.venue?.name,
                    round: fixture.league.round,
                    source: 'api-sports',
                    isLive: fixture.fixture.status.short === 'LIVE' || 
                           fixture.fixture.status.short === 'HT' || 
                           fixture.fixture.status.short === 'ET'
                });
            }
        }
    });
    
    return opportunities;
}

function getTeamName(marketKey, fixture) {
    switch(marketKey) {
        case 'home': return `${fixture.teams.home.name} Победа`;
        case 'away': return `${fixture.teams.away.name} Победа`;
        case 'draw': return 'Ничья';
        default: return marketKey;
    }
}

// Расчет прибыли
function calculateArbitrageProfit(odds1, odds2) {
    const inversion = (1 / odds1) + (1 / odds2);
    const profit = 1 - inversion;
    return Math.max(0, profit); // Не отрицательная
}

// Расчет ставок
function calculateStakes(odds1, odds2, bankroll) {
    const totalStake = Math.min(bankroll, 10000);
    
    const stake1 = (totalStake / odds1) / ((1 / odds1) + (1 / odds2));
    const stake2 = (totalStake / odds2) / ((1 / odds1) + (1 / odds2));
    
    const totalReturn = stake1 * odds1;
    const profit = totalReturn - (stake1 + stake2);
    const roi = (profit / (stake1 + stake2)) * 100;
    
    return {
        stake1: Math.round(stake1),
        stake2: Math.round(stake2),
        totalStake: Math.round(stake1 + stake2),
        totalReturn: Math.round(totalReturn),
        profit: Math.round(profit),
        roi: parseFloat(roi.toFixed(2))
    };
}

// Расширенный поиск вилок (сохранение для обратной совместимости)
app.get('/api/arbitrage/advanced', async (req, res) => {
    try {
        const { 
            date = new Date().toISOString().split('T')[0],
            minProfit = 0.3,
            leagues = '',
            timezone = 'Europe/Moscow'
        } = req.query;
        
        console.log(`\n🔍 РАСШИРЕННЫЙ ПОИСК ВИЛОК`);
        
        // Получаем матчи
        const params = {
            date: date,
            timezone: timezone
        };
        
        if (leagues) {
            params.league = leagues;
        }
        
        const fixturesData = await fetchAPISports('/fixtures', params);
        
        if (!fixturesData.response || fixturesData.response.length === 0) {
            return res.json({
                success: true,
                data: [],
                count: 0,
                message: 'Матчей не найдено'
            });
        }
        
        // Анализируем матчи в реальном времени с прогрессом
        const results = await analyzeFixturesInParallel(fixturesData.response, parseFloat(minProfit));
        
        res.json({
            success: true,
            ...results,
            timestamp: Date.now()
        });
        
    } catch (error) {
        console.error('❌ Ошибка расширенного поиска:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Параллельный анализ матчей
async function analyzeFixturesInParallel(fixtures, minProfit) {
    const minProfitDecimal = minProfit / 100;
    const batchSize = 5; // Обрабатываем по 5 матчей за раз
    const allOpportunities = [];
    
    console.log(`📊 Параллельный анализ ${fixtures.length} матчей...`);
    
    for (let i = 0; i < fixtures.length; i += batchSize) {
        const batch = fixtures.slice(i, i + batchSize);
        console.log(`   Пакет ${Math.floor(i/batchSize) + 1}/${Math.ceil(fixtures.length/batchSize)}: ${batch.length} матчей`);
        
        const batchPromises = batch.map(async (fixture) => {
            try {
                const oddsData = await fetchAPISports('/odds', {
                    fixture: fixture.fixture.id,
                    bookmaker: BOOKMAKER_IDS,
                    bet: '1'
                }, false); // Не кэшируем при параллельной обработке
                
                if (!oddsData.response || oddsData.response.length < 2) {
                    return [];
                }
                
                const allBookmakerOdds = extractAllBookmakerOdds(oddsData.response);
                return findArbitrageBetweenAllBookmakers(fixture, allBookmakerOdds, minProfitDecimal);
                
            } catch (error) {
                console.log(`   ⚠️  Ошибка матча ${fixture.fixture.id}: ${error.message}`);
                return [];
            }
        });
        
        const batchResults = await Promise.allSettled(batchPromises);
        
        batchResults.forEach(result => {
            if (result.status === 'fulfilled') {
                allOpportunities.push(...result.value);
            }
        });
        
        // Небольшая задержка между пакетами
        if (i + batchSize < fixtures.length) {
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }
    
    // Сортируем по прибыли
    allOpportunities.sort((a, b) => b.profit - a.profit);
    
    return {
        data: allOpportunities,
        count: allOpportunities.length,
        processed: fixtures.length,
        source: 'api-sports-parallel'
    };
}

// Получение подробной информации о матче
app.get('/api/fixture/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const data = await fetchAPISports('/fixtures', { id: id });
        
        res.json({
            success: true,
            data: data.response?.[0] || null,
            timestamp: Date.now()
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Получение коэффициентов для конкретного матча
app.get('/api/fixture/:id/odds', async (req, res) => {
    try {
        const { id } = req.params;
        const data = await fetchAPISports('/odds', {
            fixture: id,
            bookmaker: BOOKMAKER_IDS
        });
        
        // Форматируем ответ
        const formattedOdds = data.response?.map(bm => ({
            bookmaker: {
                id: bm.bookmaker.id,
                name: bm.bookmaker.name
            },
            markets: bm.bets.map(bet => ({
                name: bet.name,
                values: bet.values.map(v => ({
                    value: v.value,
                    odd: parseFloat(v.odd)
                }))
            }))
        })) || [];
        
        res.json({
            success: true,
            data: formattedOdds,
            count: formattedOdds.length,
            timestamp: Date.now()
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Статистика использования API
app.get('/api/stats', async (req, res) => {
    try {
        const cacheStats = cache.getStats();
        const healthData = await fetchAPISports('/status', {}, false);
        
        res.json({
            success: true,
            cache: {
                hits: cacheStats.hits,
                misses: cacheStats.misses,
                keys: cacheStats.keys,
                size: Math.round(cacheStats.ksize / 1024) + ' KB'
            },
            api: {
                plan: healthData.response?.account?.plan || 'Free',
                requests: healthData.response?.requests || {},
                limits: {
                    day: healthData.response?.requests?.limit_day || 100,
                    month: healthData.response?.requests?.limit_month || 3000
                }
            },
            bookmakers: Object.values(BOOKMAKERS),
            timestamp: Date.now()
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// Очистка кэша
app.post('/api/cache/clear', (req, res) => {
    const count = cache.keys().length;
    cache.flushAll();
    
    console.log(`🧹 Очищен кэш (${count} записей)`);
    
    res.json({
        success: true,
        message: `Кэш очищен (${count} записей)`,
        timestamp: Date.now()
    });
});

// Статические файлы
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/style.css', (req, res) => res.sendFile(path.join(__dirname, 'style.css')));
app.get('/script.js', (req, res) => res.sendFile(path.join(__dirname, 'script.js')));

app.listen(PORT, () => {
    console.log(`📊 Эндпоинты:`);
    console.log(`   http://localhost:${PORT} - интерфейс`);
    console.log(`   http://localhost:${PORT}/api/health - проверка API`);
    console.log(`   http://localhost:${PORT}/api/arbitrage - поиск вилок`);
    console.log(`   http://localhost:${PORT}/api/arbitrage/advanced - расширенный поиск`);
    console.log(`   http://localhost:${PORT}/api/stats - статистика`);
    console.log(`   http://localhost:${PORT}/api/cache/clear - очистка кэша (POST)`);
    console.log(`\n⚡ Система готова к работе! Только реальные данные!`);
});