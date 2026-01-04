const axios = require('axios');
require('dotenv').config();

const API_SPORTS_KEY = process.env.API_SPORTS_KEY;

if (!API_SPORTS_KEY) {
    console.error('❌ API_SPORTS_KEY не найден в .env');
    console.log('Создайте файл .env с: API_SPORTS_KEY=ваш_ключ');
    process.exit(1);
}

async function testAPISports() {
    console.log('🔍 Тестирование API-Sports.io...');
    console.log(`Ключ: ${API_SPORTS_KEY.substring(0, 8)}...`);
    
    const endpoints = [
        {
            name: 'Статус API',
            url: 'https://v3.football.api-sports.io/status',
            headers: { 'x-rapidapi-key': API_SPORTS_KEY }
        },
        {
            name: 'Лиги',
            url: 'https://v3.football.api-sports.io/leagues',
            params: { season: 2024, current: 'true' },
            headers: { 'x-rapidapi-key': API_SPORTS_KEY }
        },
        {
            name: 'Букмекеры',
            url: 'https://v3.football.api-sports.io/bookmakers',
            headers: { 'x-rapidapi-key': API_SPORTS_KEY }
        }
    ];
    
    for (const endpoint of endpoints) {
        console.log(`\n📡 Тест: ${endpoint.name}`);
        console.log(`URL: ${endpoint.url}`);
        
        try {
            const response = await axios.get(endpoint.url, {
                headers: endpoint.headers,
                params: endpoint.params,
                timeout: 10000
            });
            
            console.log(`✅ Успех! Статус: ${response.status}`);
            console.log(`📊 Результатов: ${response.data.results || 'N/A'}`);
            
            if (response.data.response && Array.isArray(response.data.response)) {
                console.log(`🔢 Количество элементов: ${response.data.response.length}`);
            }
            
            // Показываем лимиты
            if (response.headers['x-ratelimit-requests-remaining']) {
                console.log(`📈 Лимиты: ${response.headers['x-ratelimit-requests-remaining']}/${response.headers['x-ratelimit-requests-limit']}`);
            }
            
        } catch (error) {
            console.log(`❌ Ошибка: ${error.response?.status || error.code}`);
            console.log(`📝 Сообщение: ${error.response?.data?.message || error.message}`);
            
            if (error.response?.data?.errors) {
                console.log(`🔍 Ошибки:`, error.response.data.errors);
            }
        }
        
        await new Promise(resolve => setTimeout(resolve, 1000)); // Задержка между запросами
    }
    
    // Тест поиска вилок
    console.log('\n🔍 Тест поиска вилок:');
    try {
        const response = await axios.get('http://localhost:3000/api/health');
        console.log(`✅ Сервер работает: ${response.data.message}`);
        
        const oddsResponse = await axios.get('http://localhost:3000/api/arbitrage?minProfit=1');
        console.log(`📊 Найдено вилок: ${oddsResponse.data.count}`);
        console.log(`🔧 Источник: ${oddsResponse.data.source}`);
        
    } catch (error) {
        console.log(`❌ Ошибка теста: ${error.message}`);
    }
}

testAPISports().catch(console.error);