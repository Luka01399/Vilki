// Симулятор данных FlashScore API
// В реальном приложении этот файл не нужен, данные будут приходить с реального API

// Глобальные демо-данные для использования в приложении
window.simulatedData = (function() {
    const sports = ['football', 'tennis', 'basketball', 'hockey'];
    const teams = {
        football: [
            { home: 'Реал Мадрид', away: 'Барселона' },
            { home: 'Манчестер Юнайтед', away: 'Ливерпуль' },
            { home: 'Бавария', away: 'Боруссия Дортмунд' },
            { home: 'Милан', away: 'Интер' },
            { home: 'ПСЖ', away: 'Олимпик Марсель' },
            { home: 'Челси', away: 'Арсенал' },
            { home: 'Атлетико Мадрид', away: 'Севилья' }
        ],
        tennis: [
            { home: 'Новак Джокович', away: 'Рафаэль Надаль' },
            { home: 'Роджер Федерер', away: 'Энди Маррей' },
            { home: 'Даниил Медведев', away: 'Карлос Алькарас' },
            { home: 'Стефанос Циципас', away: 'Александр Зверев' }
        ],
        basketball: [
            { home: 'Лейкерс', away: 'Селтикс' },
            { home: 'Голден Стэйт', away: 'Чикаго Буллз' },
            { home: 'ЦСКА', away: 'Зенит' },
            { home: 'Барселона', away: 'Реал Мадрид' }
        ],
        hockey: [
            { home: 'СКА', away: 'ЦСКА' },
            { home: 'Ак Барс', away: 'Салават Юлаев' },
            { home: 'Динамо М', away: 'Спартак' },
            { home: 'Трактор', away: 'Металлург' }
        ]
    };
    
    const events = [];
    
    // Генерируем демо-события
    sports.forEach(sport => {
        teams[sport].forEach((teamPair, index) => {
            // Базовые коэффициенты
            const baseOdds1 = 1.3 + Math.random() * 1.7;
            const baseOdds2 = 1.3 + Math.random() * 1.7;
            
            // Коэффициенты Fonbet (немного выше/ниже)
            const fonbetOdds1 = baseOdds1;
            const fonbetOdds2 = baseOdds2;
            
            // Коэффициенты Parimatch (создаем возможности для вилок)
            const variation = 0.05 + Math.random() * 0.15;
            const parimatchOdds1 = index % 3 === 0 ? baseOdds1 * (1 + variation) : baseOdds1 * (1 - variation);
            const parimatchOdds2 = index % 3 === 0 ? baseOdds2 * (1 - variation) : baseOdds2 * (1 + variation);
            
            // Время события (ближайшие 24 часа)
            const eventTime = new Date(Date.now() + (index + 1) * 2 * 3600000);
            
            events.push({
                id: `event_${sport}_${index}`,
                time: eventTime.toISOString(),
                name: `${teamPair.home} - ${teamPair.away}`,
                sport: sport,
                homeTeam: teamPair.home,
                awayTeam: teamPair.away,
                odds: {
                    fonbet: {
                        homeWin: parseFloat(fonbetOdds1.toFixed(2)),
                        awayWin: parseFloat(fonbetOdds2.toFixed(2)),
                        draw: sport === 'football' ? parseFloat((2.0 + Math.random() * 1.5).toFixed(2)) : null
                    },
                    parimatch: {
                        homeWin: parseFloat(parimatchOdds1.toFixed(2)),
                        awayWin: parseFloat(parimatchOdds2.toFixed(2)),
                        draw: sport === 'football' ? parseFloat((2.0 + Math.random() * 1.5).toFixed(2)) : null
                    }
                }
            });
        });
    });
    
    // Добавляем несколько событий с явными вилками
    events.push({
        id: 'event_football_arb_1',
        time: new Date(Date.now() + 3 * 3600000).toISOString(),
        name: 'Зенит - Спартак',
        sport: 'football',
        homeTeam: 'Зенит',
        awayTeam: 'Спартак',
        odds: {
            fonbet: {
                homeWin: 1.85,
                awayWin: 3.90,
                draw: 3.40
            },
            parimatch: {
                homeWin: 1.95,
                awayWin: 3.60,
                draw: 3.50
            }
        }
    });
    
    events.push({
        id: 'event_tennis_arb_1',
        time: new Date(Date.now() + 4 * 3600000).toISOString(),
        name: 'Андрей Рублев - Каспер Рууд',
        sport: 'tennis',
        homeTeam: 'Андрей Рублев',
        awayTeam: 'Каспер Рууд',
        odds: {
            fonbet: {
                homeWin: 1.70,
                awayWin: 2.15
            },
            parimatch: {
                homeWin: 1.80,
                awayWin: 2.05
            }
        }
    });
    
    return { events };
})();

console.log('Демо-данные FlashScore API загружены. Доступны как window.simulatedData');