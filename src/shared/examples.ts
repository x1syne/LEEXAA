import type {Member,Publication} from './club.js';
export function examplesFeed(){
  const members:Member[]=[],posts:Publication[]=[];
  {
    const save=(entry:Member|Publication)=>'name' in entry?members.push(entry):posts.push(entry);
    const ago=(d:number)=>new Date(Date.now()-86400000*d).toISOString();
    const examples=[
      ['Лиза Орлова','Волейбол','Доигровщица. Работаю над последними двумя шагами.',51,58],
      ['Марк Ким','Баскетбол','Иду к первому данку с двух ног.',68,73],
      ['Артём Власов','Пляжный волейбол','Сравниваю прыжок на песке и в зале.',53,56],
    ] as const;
    examples.forEach(([name,sport,bio,start,last],i)=>save({
      id:'example-'+(i+1),example:true,name,sport,bio,
      scores:[{day:ago(25-i*4).slice(0,10),cm:start,method:'reach',type:'approach'},
        {day:ago(2).slice(0,10),cm:last,method:'reach',type:'approach'}]
    }));
    const memes=[
      ['Лёха Павс','Волейбол','Вышел на замену. Остался на аватарке.'],
      ['Тимоти Шаламе','Баскетбол','Прилетел из Дюны. В песке прыгалось хуже.'],
      ['Жордан Мяукл','Данки','Рост 28 см. Размах лап засекречен.'],
    ];
    memes.forEach(([name,sport,bio],i)=>save({id:'meme-'+i,name,sport,bio,example:true,scores:[
      {day:ago(21).slice(0,10),cm:[86,64,43][i],method:'reach',type:'approach'},
      {day:ago(1).slice(0,10),cm:[93,61,43][i],method:'reach',type:'approach'}
    ]}));
    function joke(i:number,text:string,hours:number,kind:'note'|'quote'='note'){
      save({id:'joke-'+hours,author:'meme-'+i,kind,text,created:ago(hours/24),likes:[],reviews:[]});
    }
    joke(0,'Заданчил в эту суку с первой попытки. Скинул тренеру видос. Он просит вернуть кольцо на нормальную высоту.',1);
    joke(2,'Лёха, я вернул. Дальше что?',2);
    joke(1,'На съёмках «Дюны» я сам делал все трюки. После вашей плиометрики спускался по лестнице с дублёром.',3);
    joke(0,'Две вещи не врут: рулетка и кореш, который ржёт за камерой.',4,'quote');
    save({id:'example-plan',author:'example-1',kind:'plan',text:'Попросила снять разбег сбоку. Из 14 минут видео 12 — кроссовки оператора. Ловите хотя бы план.',created:ago(1),likes:[],reviews:[],
      plan:{title:'Ритм разбега',kind:'technique',description:'Два варианта одного движения для сравнения на видео.',exercises:[
        {title:'Разбег без прыжка',sets:2,reps:3,restS:45,cues:'Отметить место постановки стоп.'},
        {title:'Прыжок с двух шагов',sets:2,reps:3,restS:90,cues:'Снять попытку сбоку.'}
      ]}});
    save({id:'example-quote',author:'example-2',kind:'quote',text:'Кто придумал день ног, тот живёт на первом этаже.',created:ago(2),likes:[],reviews:[]});
    save({id:'example-note',author:'example-3',kind:'note',text:'Прыгнул на песке на 8 см ниже. Записал в дневник, что площадка ушла вниз.',created:ago(3),likes:[],reviews:[]});
  }

  return {members,posts,me:'guest'};
}
