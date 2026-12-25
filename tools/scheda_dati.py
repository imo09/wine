#!/usr/bin/env python3
"""Genera dist/data/scheda.js (window.AIS_SCHEDA) e controlla che ogni voce rimandi a unità esistenti nei capitoli.
Uso: python3 tools/scheda_dati.py [--parole]   (--parole elenca le parole non presenti nei passaggi citati)

Le spiegazioni sono riformulazioni brevi dei capitoli V2_*. Ogni spiegazione cita le unità da cui deriva:
"2.2-031..033" = V2.2.2-031, V2.2.2-032, V2.2.2-033. Il paragrafo (par) si ricava dalle unità."""
import json, os, re, sys
from lxml import html as LH

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'dist', 'data')

# ---------------------------------------------------------------- contenuti
# termine: T(id, termine, definizione, quando si usa, unità, nota per frizzanti e spumanti, unità della nota, raro)
# raro=1: il capitolo 7 dice che in frizzanti e spumanti il termine non si trova, o è un'eccezione, o è un segno negativo


def T(id, t, d, q, u, sp='', spu='', raro=0, tinta=''):
    o = {'id': id, 't': t, 'def': d, 'quando': q, 'u': u}
    if sp:
        o['sp'] = {'txt': sp, 'u': spu}
        if raro:
            o['sp']['raro'] = True
    if tinta:
        o['tinta'] = tinta
    return o


def qualita(pref, righe):
    return [T(pref + '-' + i, t, d, q, u) for i, t, d, q, u in righe]


VISIVO = [
 dict(id='limpidezza', titolo='Limpidezza', colore='grigio', icona='limpidezza',
  che_cose="È la constatazione di due aspetti del vino colti con la vista: la pulizia e la luminosità. Non esprime un giudizio di valore.", u='2.2-001,002',
  come="Porta il vino all'altezza degli occhi, verso una fonte luminosa. Se è ricco di materia colorante, inclina il calice in avanti di 45 gradi sopra un foglio bianco: con una pulizia perfetta i caratteri stampati sul foglio si leggono ben definiti.", uc='2.2-027..029',
  sapere=[("Contano solo le impurità nate dall'evoluzione del vino. Pulviscolo, fibre o frammenti di sughero non c'entrano.", '2.2-015,016'),
          ("Per cogliere la brillantezza può aiutare guardare a distanza i calici di altre persone.", '2.2-050,051')],
  legami=[('acidita', "La luminosità è di norma accentuata da un pH basso: si trova nei vini con vivace acidità.", '2.2-020,021'),
          ('colore', "Più il vino è ricco di sostanze pigmentanti, meno è trasparente.", '2.2-024,025')],
  serie=[dict(id='limpidezza', titolo='', termini=[
   T('velato', 'Velato', "Trama offuscata, annebbiata, con una diffusa opalescenza. La trasparenza manca anche quando la materia colorante è minima.", "Vini con un deposito fine riportato in sospensione, come quelli \"col fondo\" e il Metodo Ancestrale. Se nasce da fenomeni non desiderati è un indice negativo.", '2.2-031..034', "Può comparire anche negli spumanti non sottoposti a sboccatura.", '7.2.4-005'),
   T('abbastanza-limpido', 'Abbastanza limpido', "Si notano lievi impurità, oppure un leggerissimo offuscamento.", "Vini strutturati e longevi con sedimenti nati da un lungo affinamento in bottiglia, oppure vini non filtrati.", '2.2-035..037', "Può accadere quando la sboccatura non ha rimosso perfettamente i depositi fini.", '7.2.4-010'),
   T('limpido', 'Limpido', "Il vino è perfettamente pulito.", "La maggior parte dei vini rossi e i vini con ricchezza cromatica, quindi con bassa trasparenza.", '2.2-038..040'),
   T('cristallino', 'Cristallino', "Non solo perfettamente pulito: anche luminoso e lucente, con ottima trasparenza.", "La maggior parte dei vini fermi, bianchi e rosé, frizzanti e spumanti. Talvolta rossi con viva acidità e poca materia colorante.", '2.2-041..044'),
   T('brillante', 'Brillante', "Lucentezza smagliante e capacità di riflettere la luce. Servono insieme un'eccellente trasparenza e un'adeguata materia colorante, necessaria al riverbero.", "Potrebbero esserlo bianchi maturi, vendemmie tardive, vini da appassimento, spumanti e frizzanti.", '2.2-045..049', "Accade in alcuni spumanti con lunghe maturazioni sui lieviti. A volte lo favoriscono le numerose bollicine.", '7.2.4-018,019'),
  ])]),
 dict(id='colore', titolo='Colore', colore='grigio', icona='colore',
  che_cose="È la tonalità del vino. Dipende dai polifenoli, che nell'uva si concentrano soprattutto nella buccia e nel vino cambiano con il tempo.", u='2.3-001,004,009',
  come="Inclina il calice in avanti. Nel cuore, la parte centrale, si leggono la tonalità dominante e la quantità di materia colorante. Sul bordo si apprezzano meglio riflessi e sfumature. L'ordine è: tonalità, quantità, sfumature, vivacità.", uc='2.3-014..021,024',
  sapere=[("Per la quantità si usano aggettivi come tenue, di media fittezza, di buona fittezza, particolarmente fitto o ricco, profondo.", '2.3-025..027'),
          ("Un colore spento, cupo, smorto o opaco può segnalare un'anomalia o un precario stato di salute.", '2.3-030,031')],
  legami=[('stato', "Tonalità e sfumature sono un primo indizio dello stato evolutivo, da confermare nelle fasi successive.", '5.1-016'),
          ('limpidezza', "La fittezza della materia colorante riduce la trasparenza.", '2.2-024,025')],
  serie=[
   dict(id='bianchi', titolo='Bianchi', che_cose="Le cinque tonalità del giallo, dalla dominante verde del verdolino al bruno del mogano.", u='2.3.1-001,005,008,012,017', vino='bianco', termini=[
    T('verdolino', 'Verdolino', "Giallo di solito poco fitto, con una dominante verde legata a tracce di clorofilla.", "Vini da uve con maturità fisiologica appena raggiunta, con decisa acidità.", '2.3.1-001..004', "Caratterizza i frizzanti giovani.", '7.2.5-011', tinta='#e6e4a0'),
    T('paglierino', 'Paglierino', "Ricorda lo stelo del grano in mietitura, con differenti livelli di saturazione.", "Di solito bianchi per un consumo rapido o per un'evoluzione breve-moderata.", '2.3.1-005..007', "Lo mostrano molti spumanti, e si può trovare anche nei frizzanti dolci.", '7.2.5-014,015', tinta='#efdc7e'),
    T('dorato', 'Dorato', "Richiama l'oro giallo. Rispetto al paglierino ha tracce più calde, che ricordano il rame.", "Spesso vini evoluti, vini da uve a piena maturazione (specie se fermentati o maturati in legno), da leggero appassimento, vendemmie tardive all'inizio del percorso.", '2.3.1-008..011', "Spumanti con maturazione ultradecennale. È positivo solo se lo accompagna la vivacità cromatica.", '7.2.5-018,019', tinta='#dba62c'),
    T('ambrato', 'Ambrato', "Il riferimento è all'ambra: dal giallo ricco del miele al giallo arancio/bruno.", "Può legarsi all'ossidazione tipica di appassimento e maturazione ossidativa, o all'inizio della maturità dei vini da uve botritizzate. Negli altri casi è un'anomalia.", '2.3.1-012..016', "Non compare tra i termini della scheda per frizzanti e spumanti.", '8.2-005', 1, tinta='#b8691f'),
    T('mogano', 'Mogano', "Bruno/ramato scuro sfumato sul biondo, tipico del legno pregiato da cui prende il nome.", "Vini da uve bianche fortificati e con lunghe maturazioni ossidative; vini da uve botritizzate nella massima maturità, di norma dopo affinamenti decennali.", '2.3.1-017..019', "Non compare tra i termini della scheda per frizzanti e spumanti.", '8.2-005', 1, tinta='#6f3a1c')]),
   dict(id='rose', titolo='Rosé', che_cose="Le cinque tonalità del rosa. Nella tinta è significativa soprattutto la durata del contatto con le bucce: bastano poche ore per cambiare aspetto al vino.", u='2.3.2-018..020', vino='rose', termini=[
    T('fiore-di-pesco', 'Fiore di pesco', "Dal bianco venato di un rosa delicato a un rosa leggermente più accentuato, con scarsa fittezza.", "Vini basati sulla vivacità olfattiva e gustativa, destinati a un rapido consumo.", '2.3.2-001..003', tinta='#f7dfda'),
    T('ramato', 'Ramato', "Rosa tenue sfumato d'arancio e colore del rame. A volte ricorda il velo di alcune varietà di cipolla.", "Fa attendere una certa evoluzione e caratteristiche gusto-olfattive più morbide.", '2.3.2-004..006', tinta='#e0a583'),
    T('salmone', 'Salmone', "Rosa antico arricchito da una maggior presenza dell'arancio, più o meno vivace.", "Vini da scelte produttive che privilegiano l'estrazione e la maturazione in legno, anche protratta.", '2.3.2-007..009', "In frizzanti e spumanti si incontra molto raramente.", '7.2.5-031', tinta='#f0987c'),
    T('corallo', 'Corallo', "Rosa scuro e profondo, con la dominante più accesa del rosso.", "Vini ottenuti con buona estrazione di sostanze coloranti, dotati di vivacità gusto-olfattiva.", '2.3.2-010..012', tinta='#e4675a'),
    T('peonia', 'Peonia', "Dal rosa pastello a un rosa più intenso, con spiccata presenza violacea.", "Di solito vini da uve ricche di antociani, con vinificazioni che valorizzano la freschezza sensoriale.", '2.3.2-013,014', tinta='#d1507f')]),
   dict(id='rossi', titolo='Rossi', che_cose="Le cinque tonalità del rosso, dal viola dell'amaranto al giallo dell'aranciato.", u='2.3.3-001,005,008,011,013', vino='rosso', termini=[
    T('amaranto', 'Amaranto', "Rosso dominato dal viola. Come tonalità dominante si ritrova di rado.", "Vini appena vinificati: novelli, oppure rossi frizzanti all'inizio del loro percorso.", '2.3.3-001..004', "Rossi frizzanti con ricca materia colorante, all'inizio del percorso.", '7.2.5-043', tinta='#8b1a4a'),
    T('rubino', 'Rubino', "Come la pietra preziosa: un rosso molto acceso in cui si distingue il viola.", "Rossi da bere nel breve periodo, oppure strutturati e longevi nella fase iniziale, con freschezza gustativa e spesso netta percezione tannica.", '2.3.3-005..007', "Rossi frizzanti da consumare nel breve periodo; più raramente spumanti.", '7.2.5-045,046', tinta='#a5142c'),
    T('carminio', 'Carminio', "Vivace colore ricavato dalla cocciniglia, il rosso emblematico per eccellenza.", "Può indicare una fase di maturità, o talvolta un passaggio nell'evoluzione dei vini con acidità meno pronunciata.", '2.3.3-008..010', tinta='#b01224'),
    T('granato', 'Granato', "Come la pietra semipreziosa: nel rosso si evidenzia il bruno/marrone.", "Vini maturati in legno o evoluti.", '2.3.3-011,012', "Si trova con difficoltà: in prodotti eccessivamente evoluti, dove è negativo, o in rare e particolarissime vinificazioni.", '7.2.5-049,050', 1, tinta='#7b2620'),
    T('aranciato', 'Aranciato', "Come i vecchi coppi: rosso di media fittezza, per perdita di materia colorante, con marcata presenza di giallo.", "Vini rossi che hanno alle spalle un lungo percorso evolutivo.", '2.3.3-013..016', "Non compare tra i termini della scheda per frizzanti e spumanti.", '8.2-005', 1, tinta='#a8481f')]),
  ]),
 dict(id='consistenza', titolo='Consistenza', colore='viola', icona='consistenza', nota='solo vini fermi', tipo='fermo',
  che_cose="È la fluidità/viscosità del vino. La produce l'attrito tra le molecole, che limitano la mobilità del liquido: più molecole ci sono, maggiore è la viscosità.", u='2.4-001,002,004',
  come="Imprimi al calice una delicata roteazione, poi fermati. Osserva tre aspetti: quanto facilmente si muove il liquido, la sua tensione e coesione superficiale, se il movimento finisce in modo lento o veloce.", uc='2.4-003,011',
  sapere=[("Archetti e lacrime sono l'effetto Marangoni e dipendono dall'alcol: più il vino ne è ricco, più gli archetti sono stretti e numerosi. L'effetto non dice nulla sulla qualità.", '2.4-020..025'),
          ("In frizzanti e spumanti non si valuta: roteare il calice accentuerebbe la dispersione dell'anidride carbonica.", '2.5-005..007')],
  legami=[('struttura', "L'assaggio può dare conferma della consistenza già riscontrata alla vista.", '4.10-004'),
          ('stato', "L'evoluzione può far crescere leggermente la consistenza, per esempio per la formazione di glicerina.", '5.1-020,021')],
  serie=[dict(id='consistenza', titolo='', termini=[
   T('scorrevole', 'Scorrevole', "Durante la roteazione si colgono buona scorrevolezza e media tensione superficiale.", "Vini di delicata struttura.", '2.4-013,014'),
   T('consistente', 'Consistente', "In superficie comincia a esserci una certa tensione e il movimento è più lento.", "Vini con maggiore ricchezza di struttura, oppure dalla chiara presenza zuccherina.", '2.4-015,016'),
   T('viscoso', 'Viscoso', "Il liquido stenta a mettersi in movimento e, pesante, si arresta in modo rapido, compatto come uno sciroppo.", "Solamente i vini particolarmente ricchi di zucchero.", '2.4-017..019')])]),
 dict(id='effervescenza-vista', titolo='Effervescenza', colore='verde', icona='bollicine', nota='solo spumanti e frizzanti', tipo='mosso',
  che_cose="Al posto della consistenza, in frizzanti e spumanti si descrivono le bollicine e la loro ascesa nel liquido. La catenella è una fila ordinata di bollicine che dal punto di nucleazione sale verso la superficie.", u='2.5-008,009',
  come="Osserva dopo la stabilizzazione iniziale del vino nel calice, senza attendere troppo a lungo. Con questi vini si comincia dalle bollicine e poi si passa a limpidezza e colore.", uc='2.5-016..019',
  sapere=[("Si descrive solo se il vino è abbastanza trasparente da lasciar vedere le bollicine.", '2.5-014,015'),
          ("L'effervescenza evidenzia un aspetto attrattivo: non definisce il valore assoluto del vino.", '2.5-073'),
          ("Per frizzanti e spumanti esiste anche una scheda dedicata, con in più la spuma e la corona.", '8.2-003')],
  legami=[('effervescenza-gusto', "All'assaggio la stessa anidride carbonica si avverte come percezione tattile.", '4.8-001'),
          ('limpidezza', "Le bollicine di anidride carbonica possono favorire l'effetto di brillantezza.", '2.2-048')],
  serie=[
   dict(id='numero', titolo='Numero catenelle', che_cose="Quante catenelle nascono di continuo da un punto preciso. Le singole bollicine che si staccano per conto proprio non contano.", u='2.5-022', termini=[
    T('num-scarse', 'Scarse', "I punti di nucleazione, e quindi le catenelle, sono solo due o tre al massimo.", "", '2.5-024'),
    T('num-medie', 'Mediamente numerose', "Le catenelle sono sufficientemente distribuite nel bevante, anche se non interessano l'intero volume liquido.", "", '2.5-025'),
    T('num-numerose', 'Numerose', "Tante catenelle, ben distribuite all'interno del calice e notevolmente attraenti.", "", '2.5-026')]),
   dict(id='velocita', titolo='Velocità ascesa', che_cose="Quanto in fretta le bollicine salgono, sospinte dalla spinta idrostatica. Altre forze e le sostanze organiche del vino possono rallentarle.", u='2.5-027..029', termini=[
    T('vel-rapida', 'Rapida', "Le bollicine salgono particolarmente veloci, spesso in modo disordinato.", "Il gas disciolto è ancora elevato, oppure i punti di nucleazione sono numerosi.", '2.5-033..036'),
    T('vel-media', 'Media', "Le bollicine salgono con discreta velocità.", "È la situazione più frequente.", '2.5-037,038'),
    T('vel-lenta', 'Lenta', "L'ascesa è pacata e ordinata, si fa quasi attendere e si segue a occhio nudo.", "Molto positiva se le bollicine sono fini, regolari e continue. Potrebbe indicare lunga sosta sui lieviti, ricchezza strutturale o lungo affinamento in bottiglia.", '2.5-039..042')]),
   dict(id='grana', titolo='Grana bollicine', che_cose="La dimensione delle bollicine. Nascono minute e, salendo, si ingrossano perché accolgono altro diossido di carbonio.", u='2.5-043..045', termini=[
    T('gra-grossolane', 'Grossolane', "La dimensione che si trova di norma nelle bevande addizionate di gas carbonico.", "In uno spumante non è un carattere positivo. Potrebbe dipendere anche da troppi punti di nucleazione, da un'errata temperatura di servizio o da un calice non adatto.", '2.5-052..054'),
    T('gra-medie', 'Mediamente fini', "L'aspetto che rientra nella norma.", "Buona parte dei vini spumanti o frizzanti.", '2.5-055'),
    T('gra-fini', 'Fini', "Bollicine di particolare finezza, quasi invisibili, che mantengono le dimensioni fino alla superficie.", "Più facili da trovare negli spumanti con lunghe maturazioni o soste in cantina, o affinati in bottiglia dopo il dégorgement.", '2.5-056,048')]),
   dict(id='persistenza-bollicine', titolo='Persistenza bollicine', che_cose="La durata e la regolarità con cui le bollicine si sviluppano nel tempo. Una certa perdita di regolarità è normale nella maggior parte delle degustazioni.", u='2.5-057,063', termini=[
    T('per-evanescenti', 'Evanescenti', "Dopo pochi secondi l'effervescenza cambia notevolmente e i punti di nucleazione spariscono.", "", '2.5-067'),
    T('per-medie', 'Mediamente persistenti', "Una discreta parte delle catenelle è ancora presente, più lenta e meno regolare: durano almeno 20-30 secondi.", "È la situazione che si riscontra con maggior frequenza.", '2.5-068..070'),
    T('per-persistenti', 'Persistenti', "Anche se è passato del tempo l'effervescenza sembra non cambiare: velocità solo leggermente frenata e catenelle di ottima regolarità.", "", '2.5-071,072')]),
  ]),
]

OLFATTIVO = [
 dict(id='intensita-olfattiva', titolo='Intensità', colore='grigio', icona='intensita',
  che_cose="È la quantità, la forza e la potenza del profumo, colto per via nasale diretta. Comprende tutte le espressioni, talvolta anche non positive.", u='3.4-001,007',
  come="Porta al naso il calice fermo e inspira con una certa decisione. Se hai appena roteato il vino per la consistenza, aspetta un momento che si stabilizzi.", uc='3.4-002..006',
  sapere=[("In frizzanti e spumanti non serve roteare: le bollicine portano in superficie le molecole odorose.", '7.3-003..007')],
  legami=[('complessita', "Già mentre valuti l'intensità puoi individuare alcuni macrodescrittori, i più volatili.", '3.7-003,004'),
          ('qualita-olfattiva', "È uno dei due parametri oggettivi della qualità olfattiva, insieme alla complessità.", '3.8-007')],
  serie=[dict(id='intensita-olfattiva', titolo='', termini=[
   T('oi-moderato', 'Moderatamente intenso', "All'olfatto l'impatto è lieve e contenuto.", "", '3.4-009', "Vini piuttosto semplici, da vitigni senza particolare personalità o da ordinarie vinificazioni.", '7.3.1-002'),
   T('oi-intenso', 'Intenso', "Il profumo ha un impatto deciso, netto, pieno.", "La maggior parte dei vini fermentati o maturati in legno, i vini da uve aromatiche, i giovani freschi e vivaci, passiti, vendemmie tardive e fortificati.", '3.4-010,011', "La maggior parte degli spumanti rifermentati in bottiglia; frizzanti e spumanti da uve aromatiche.", '7.3.1-004,005'),
   T('oi-molto', 'Molto intenso', "Massima potenza, che si avverte già avvicinando il calice al naso.", "Non così frequente: vini di spiccata espressività.", '3.4-012,013', "In queste categorie si riscontra raramente.", '7.3.1-008')])]),
 dict(id='descrittori', titolo='Descrittori', colore='grigio', icona='descrittori', multipla=True,
  che_cose="Sono le famiglie di riconoscimenti, cioè i maggiori raggruppamenti di profumi omogenei per origine. Servono a far comprendere le specificità del vino all'olfatto.", u='3.5-003,004',
  come="Nomina prima le famiglie, dalle più intense alle più delicate. Poi entra nel dettaglio: il generico \"fruttato\" non dice nulla se non precisi quale frutta.", uc='3.5-005,006,011,016',
  sapere=[("La descrizione apre con le famiglie, poi entra nel dettaglio. Per esempio: fruttati di pesca gialla, pera candita e mandarino; vegetali di timo e salvia; spezie con un richiamo a cannella e pepe bianco.", '3.5-087..090'),
          ("Un sentore non deve per forza appartenere a una famiglia: è il caso del burro o del cuoio.", '3.5-081..084')],
  legami=[('complessita', "Riconoscere solo fruttato e floreale non crea complessità: conta la varietà all'interno delle famiglie.", '3.7-015'),
          ('stato', "Un fruttato ancora fresco non fa pensare alla maturità. Confetture e frutta disidratata non si trovano, in genere, a poca distanza dalla vendemmia.", '5.1-025,026')],
  serie=[
   dict(id='descrittori-1', titolo='', etichetta='prima colonna', termini=[
    T('aromatico', 'Aromatico', "Nel vino si riconoscono i profumi dell'uva, cioè quelli primari, già percepibili annusando o masticando gli acini.", "Pochissime varietà. Esempi: Traminer aromatico e Zibibbo.", '3.5-018..022', "Per esempio gli spumanti da moscato bianco dell'astigiano o il Fior d'Arancio dei Colli Euganei.", '7.4-004'),
    T('varietale', 'Varietale', "Si riconoscono i marcatori caratteristici che rimandano al vitigno di origine.", "Esempi: violetta nel nebbiolo, marasca nel sangiovese, bosso nel sauvignon.", '3.5-024,027..029'),
    T('fruttato', 'Fruttato', "Tutte le sensazioni riconducibili alla frutta: fresca, perfettamente matura o lavorata, come confetture, canditi, frutta disidratata o in alcol.", "Un sentore di frutta si può individuare praticamente in ogni vino. I maggiori responsabili sono gli esteri.", '3.5-031..033,014')]),
   dict(id='descrittori-2', titolo='', etichetta='seconda colonna', termini=[
    T('floreale', 'Floreale', "Tutti i riconoscimenti dei profumi dei fiori, freschi oppure appassiti o secchi.", "Di solito fiori dai petali chiari, bianchi o gialli, nei vini bianchi; fiori più scuri, rossi o viola, nei rossi.", '3.5-035,038,040,041'),
    T('vegetale', 'Vegetale', "I sentori, freschi o essiccati, del mondo vegetale.", "Erba, fieno, piante erbacee, foglie e gemme; più specifiche le erbe aromatiche e le note resinoso-balsamiche.", '3.5-044..047'),
    T('fragrante', 'Fragrante', "Dice la forza e la freschezza di un profumo. Si identifica solo per via nasale diretta.", "Più spesso unito a fruttato o floreale: frutta appena raccolta, fiori appena recisi. Può distinguere i vini giovani, fermi o frizzanti.", '3.5-048,050,052..054')]),
   dict(id='descrittori-3', titolo='', etichetta='terza colonna', termini=[
    T('speziato', 'Speziato', "I sentori che ricordano le spezie, per esempio pepe e vaniglia. È forse la sensazione più facile da riconoscere.", "Lo danno soprattutto terpeni, aldeidi, fenoli e lattoni.", '3.5-055,056,057,059'),
    T('pasticceria', 'Pasticceria/Panificazione', "I profumi dei prodotti da forno in genere, fino a pasta frolla, dessert e pasticcini alla crema.", "Ha attinenza anche con il lievito: spumanti Metodo Classico o rifermentati in autoclave.", '3.5-060..062,065,066', "Il pane in lievitazione è frequente soprattutto negli spumanti rifermentati in autoclave o con brevi maturazioni sui lieviti.", '7.4-026'),
    T('empireumatico', 'Empireumatico', "Gli odori generati dalla combustione, dal greco pyros, fuoco: cenere, braci, legno tostato, paglia bruciata, fumo di tabacco.", "Spesso nasce dalla sosta in barrique. Ne fanno parte anche pane tostato, nocciola, caffè e cioccolato.", '3.5-070,071,073..075')]),
  ]),
 dict(id='complessita', titolo='Complessità', colore='grigio', icona='complessita',
  che_cose="È la varietà e l'articolazione dei diversi riconoscimenti, colti in modo netto e in successione, per via nasale diretta e retronasale.", u='3.7-001,002',
  come="Dopo l'intensità, imprimi al calice alcune roteazioni e inspira in modo alternato e distanziato. Aiuta anche assaggiare una modesta quantità di vino, unicamente per identificare gli aromi.", uc='3.7-005..008',
  sapere=[("Non è un conteggio dei descrittori: conta riconoscere con facilità, in pochi minuti, profumi diversi tra le famiglie e dentro le stesse famiglie.", '3.7-012..014'),
          ("Tra un'olfazione e l'altra lascia passare almeno quindici o venti secondi.", '3.2-021')],
  legami=[('descrittori', "La crea la varietà dentro le famiglie: per esempio ciliegia, lampone e mirtillo, oppure viola, rosa rossa e peonia.", '3.7-015,016'),
          ('qualita-olfattiva', "Entra nella qualità come parametro oggettivo, sempre rispetto alla categoria.", '3.8-007,013')],
  serie=[dict(id='complessita', titolo='', termini=[
   T('co-moderato', 'Moderatamente complesso', "Anche insistendo nell'olfazione si riconoscono pochi profumi.", "Perlopiù vini giovani, vinificati in riduzione e destinati a una breve evoluzione; oppure vini di maggior personalità non ancora completamente espressi.", '3.7-018..021', "Perlopiù frizzanti e spumanti giovani.", '7.4.1-002'),
   T('co-complesso', 'Complesso', "Si colgono con facilità più gruppi di descrittori, con una certa differenziazione dentro le famiglie.", "Vini maturati in legno o concepiti per l'evoluzione; passiti, vendemmie tardive, fortificati.", '3.7-022..024', "Raro nei frizzanti, frequente negli spumanti con lunghe maturazioni.", '7.4.1-005,006'),
   T('co-ampio', 'Ampio', "Sfaccettature immediate e continue, su tutta la gamma dei riconoscimenti, con una buona presenza di profumi terziari.", "Vini di notevole personalità, probabilmente arrivati alla maturità espressiva.", '3.7-025..027', "È il tratto dei più grandi spumanti metodo classico.", '7.4.1-010')])]),
 dict(id='qualita-olfattiva', titolo='Qualità olfattiva', colore='rosso', icona='qualita',
  che_cose="È il valore dell'esame olfattivo: lo esprime l'insieme di ciò che hai descritto in questa fase.", u='3.8-001,002',
  come="Unisci due parametri. Quello oggettivo è il valore di intensità e complessità rispetto alla categoria. Quello soggettivo è l'esperienza: purezza olfattiva, espressività, carattere, eleganza, attrattiva, rispondenza al modello.", uc='3.8-006,007,013..017',
  sapere=[("Lo stesso \"moderatamente complesso\" può valere ottimo in un novello e arrivare a malapena al buono in un passito.", '3.8-009..012'),
          ("Se anomalie, alterazioni o difetti portano il vino sotto l'accettabile, la degustazione si interrompe e il campione si scarta.", '3.8-032')],
  legami=[('intensita-olfattiva', "Parametro oggettivo.", '3.8-007'), ('complessita', "Parametro oggettivo.", '3.8-007'),
          ('qualita-complessiva', "Racconta quanto vale l'esame olfattivo e confluisce nel valore complessivo.", '5.3-002,006')],
  serie=[dict(id='qualita-olfattiva', titolo='', termini=qualita('qo', [
   ('accettabile', 'Accettabile', "Vino tecnicamente corretto, ma senza caratteri ben definiti e scarso di espressività.", "Equivale a dirlo banale: non raggiunge il valore di riferimento, il buono.", '3.8-025,020'),
   ('buono', 'Buono', "Intensità, complessità, pulizia e rispondenza alla tipologia sono quelle attese, con adeguata gradevolezza.", "È il valore di riferimento, la positività della norma.", '3.8-026,020'),
   ('distinto', 'Distinto', "Nella sua categoria si distingue dai precedenti per maggior carattere ed espressività.", "", '3.8-027'),
   ('ottimo', 'Ottimo', "Riconoscimenti con forza e varietà: profilo olfattivo elevato, sostenuto da piacevolezza e carattere.", "", '3.8-028,029'),
   ('eccellente', 'Eccellente', "Vini espressivi e di grande personalità per la categoria: sfaccettature variegate, eleganza distintiva, piacevolezza ricercata.", "Il massimo pregio: si continuerebbe ad annusarli senza smettere mai.", '3.8-030,031,023')]))]),
]

GUSTO = [
 dict(id='dolcezza', titolo='Dolcezza', colore='grigio', icona='dolcezza', gruppo='morbidezza',
  che_cose="È la sensazione data dagli zuccheri dell'uva, soprattutto glucosio e fruttosio, che i lieviti non hanno trasformato durante la fermentazione.", u='4.2-001,002,007,010',
  come="Non dipende solo dagli zuccheri presenti: conta anche il rapporto tra morbidezze e durezze. Non lasciare che il gusto personale influenzi la quantificazione.", uc='4.2-016,017',
  sapere=[("Con qualche grammo di zucchero si ha solo un contributo alla rotondità: resta sotto la soglia di identificazione.", '4.2-013,014'),
          ("Una dolcezza univoca e dominante, che copre gli altri effetti gustativi, è negativa e si definisce stucchevole. È rarissima.", '4.2-025..027')],
  legami=[('rotondita', "Gli zuccheri semplici possono sostenere la rotondità.", '4.4-006'),
          ('acidita', "Parti morbide e parti dure si mascherano a vicenda.", '4.1-024')],
  serie=[dict(id='dolcezza', titolo='', termini=[
   T('secco', 'Secco', "Non si avverte alcuna dolcezza.", "", '4.2-019'),
   T('poco-dolce', 'Poco dolce', "La presenza di zucchero è lieve, delicata, sfumata.", "", '4.2-020'),
   T('mod-dolce', 'Moderatamente dolce', "Dolcezza di livello medio, chiara e riconoscibile.", "", '4.2-021'),
   T('dolce', 'Dolce', "Dolcezza netta, piena, decisa.", "", '4.2-022'),
   T('molto-dolce', 'Molto dolce', "Dolcezza potente e particolarmente marcata.", "Si può paragonare a quella del miele all'assaggio.", '4.2-023,024', "Nei frizzanti e negli spumanti questo livello non è riscontrabile.", '7.5.1-007', 1)])]),
 dict(id='acidita', titolo='Acidità', colore='grigio', icona='acidita', gruppo='durezza',
  che_cose="È la sensazione data da tutti gli acidi del vino, paragonabile a quella che si prova assaggiando un limone e seguita da una salivazione riflessa.", u='4.5-001..003',
  come="Riconosci due fasi: il rapido impatto del gusto acido quando il vino tocca i recettori e, dopo qualche secondo, la salivazione copiosa e fluente.", uc='4.5-040,041',
  sapere=[("Si dice \"fresco\" perché la salivazione dà una sensazione rinfrescante, una pseudofreschezza opposta all'effetto asciugante dell'alcol.", '4.5-042,043'),
          ("Il più rappresentativo degli acidi dell'uva è il tartarico (2-5 g/l).", '4.5-014,015')],
  legami=[('alcolicita', "Gli acidi provocano una salivazione rinfrescante e riducono l'effetto asciugante dell'alcol.", '4.3-008'),
          ('tannicita', "La presenza di acidi può aumentare la percezione di astringenza.", '4.6-034'),
          ('limpidezza', "L'acidità è fondamentale per la vivacità cromatica.", '4.5-044')],
  serie=[dict(id='acidita', titolo='', termini=[
   T('poco-fresco', 'Poco fresco', "Impatto acido limitato, quasi mascherato, con salivazione delicata.", "Può essere un vino in cui l'acidità non è mai stata portante, probabilmente un rosso o un rosé al culmine dell'evoluzione.", '4.5-047,048', "Per queste tipologie è una situazione poco avvalorante.", '7.5.4-004', 1),
   T('mod-fresco', 'Moderatamente fresco', "Acidità mediamente avvertibile, che non sovrasta le altre sensazioni.", "Può corrispondere alla maturità della maggior parte dei bianchi e di alcuni rosé. Anche vini da dessert e molti rossi.", '4.5-049..051', "Può corrispondere alla piena maturità di frizzanti o di spumanti dolci.", '7.5.4-006'),
   T('fresco', 'Fresco', "Impatto acido e reazione salivare si riconoscono subito e danno vivacità all'assaggio.", "La maggior parte dei frizzanti e degli spumanti, molti bianchi in gioventù; avvertibile anche nei rossi.", '4.5-052..054'),
   T('vibrante', 'Vibrante', "Acidità potente, incisiva e gradevole, che dà slancio e personalità. Salivazione copiosa e prolungata, grande pulizia finale.", "Non comune: alcuni bianchi secchi, vendemmie tardive o spumanti di areali climaticamente freddi.", '4.5-055..059', "Tra i frizzanti si coglie talvolta in alcune espressioni del Lambrusco di Sorbara.", '7.5.4-013'),
   T('acidulo', 'Acidulo', "Percezione dominante, quasi mordace e aspra, con una contrazione gengivale ben riconoscibile.", "Non frequente. Solo in alcuni casi è tipica e positiva per vitigno, territorio o annata.", '4.5-060..063')])]),
 dict(id='alcolicita', titolo='Alcolicità', colore='grigio', icona='alcolicita', gruppo='morbidezza',
  che_cose="È la percezione dello pseudocalore: una sensazione tattile di calore crescente, che l'alcol genera con il suo effetto vasodilatatore e caustico.", u='4.3-005,006',
  come="Tieni il vino in bocca il tempo necessario perché l'alcol agisca. Dopo la deglutizione aspetta qualche secondo e concentrati sul calore in fondo al cavo orale.", uc='4.3-009..011',
  sapere=[("La correlazione con il titolo alcolometrico c'è solo in parte, perché altre componenti possono influenzare lo pseudocalore.", '4.3-007,008')],
  legami=[('acidita', "Gli acidi riducono l'effetto asciugante dell'alcol.", '4.3-008'),
          ('tannicita', "L'alcol può ridurre la percezione di astringenza.", '4.6-031,032'),
          ('consistenza', "Archetti stretti e numerosi fanno supporre una presenza alcolica, da riscontrare all'assaggio.", '2.4-022,041')],
  serie=[dict(id='alcolicita', titolo='', termini=[
   T('poco-caldo', 'Poco caldo', "Falso calore vago, quasi inesistente.", "Alcol molto basso o gradevolmente mascherato. Esempi: Moscato d'Asti e altri frizzanti, alcuni Eiswein/Icewine.", '4.3-013..016'),
   T('mod-caldo', 'Moderatamente caldo', "Percezione delicata, ma riconoscibile in modo chiaro.", "Presenza alcolica contenuta, o affievolita da sensazioni di durezza.", '4.3-017,018'),
   T('caldo', 'Caldo', "Percezione pseudocalorica ben riconoscibile e decisa.", "Vini dal contenuto alcolico medio.", '4.3-019,020'),
   T('molto-caldo', 'Molto caldo', "Il falso calore è in rilievo e si espande in fondo al cavo orale.", "Di norma vini con una ricca componente alcolica ed estrattiva.", '4.3-021,022', "Situazione rarissima, eventualmente legata alla spumantizzazione di vini passiti dolci.", '7.5.2-009', 1),
   T('alcolico', 'Alcolico', "Il falso calore è in pieno rilievo e si comincia ad avvertire, gradevolmente, lo pseudobruciore.", "Situazione normale, anche se non scontata, per esempio nei vini fortificati.", '4.3-023,024', "In queste tipologie non dovrebbe verificarsi: se c'è, è negativa.", '7.5.2-011', 1)])]),
 dict(id='tannicita', titolo='Tannicità', colore='grigio', icona='tannicita', gruppo='durezza',
  che_cose="È l'effetto astringente provocato dai tannini: secchezza, rugosità, durezza e corrugamento sulla lingua. Si riconosce soprattutto nei rossi fermentati con macerazione delle bucce.", u='4.6-001,002,026',
  come="Valuta quanto l'astringenza è presente e anche la sua qualità: verde/amara, gradevolmente amara, decisa e rugosa. Lascia passare qualche minuto tra un vino e l'altro, perché l'effetto si accumula.", uc='4.6-036..040,043..045',
  sapere=[("Tannini nel vino: 1,6-3,5 g/l nei rossi macerati sulle bucce, 0,2-1 g/l nei rosé, di norma meno di 0,5 g/l negli altri.", '4.6-003..005'),
          ("I tannini della buccia si distinguono per maggior finezza rispetto a quelli di raspi e vinaccioli.", '4.6-018,019')],
  legami=[('effervescenza-gusto', "L'anidride carbonica rafforza l'effetto astringente.", '7.5.5-002'),
          ('stato', "Trasformandosi nel tempo, il tannino perde parte dell'effetto astringente.", '5.1-034,035'),
          ('alcolicita', "L'alcol può ridurre la percezione di astringenza.", '4.6-031,032')],
  serie=[dict(id='tannicita', titolo='', termini=[
   T('poco-tannico', 'Poco tannico', "Astringenza delicata, sottile, sfumata.", "Rosé, bianchi ottenuti per macerazione e, molto raramente, alcuni vini bianchi.", '4.6-047,048', "Alcuni frizzanti e spumanti rosé o rossi.", '7.5.5-005'),
   T('mod-tannico', 'Moderatamente tannico', "Effetto ruvido e asciutto mediamente riconoscibile, ben integrato con le altre componenti.", "Rossi semplici destinati a un rapido consumo, oppure rossi strutturati in fase di maturità.", '4.6-049,050', "Rossi frizzanti di struttura semplice.", '7.5.5-008'),
   T('tannico', 'Tannico', "Percezione netta ma non dominante, ben supportata dalle altre. Con la deglutizione sfuma.", "Molti rossi da media/lunga evoluzione, degustati prima della maturità.", '4.6-051..053', "Molto raramente, solo in alcuni rossi frizzanti, per esempio la Bonarda dell'Oltrepò Pavese.", '7.5.5-011', 1),
   T('tenace', 'Tenace', "Astringenza decisa, piena, potente e dominante, con un piacevole effetto asciutto e ruvido che insiste a lungo.", "Vini strutturati all'inizio del cammino evolutivo, specie da varietà ricche di polifenoli.", '4.6-054..056', "È riscontrabile solo in altre tipologie di vini.", '7.5.5-014', 1),
   T('astringente', 'Astringente', "Effetto particolarmente potente e sproporzionato, con fastidiosa contrazione delle gengive e totale mancanza di gradevolezza.", "Potrebbe percepirsi in alcuni grandi rossi durante la lavorazione. Nei vini in commercio non è apprezzabile.", '4.6-057..060', "Nei vini in commercio non è apprezzabile.", '7.5.5-017', 1)])]),
 dict(id='rotondita', titolo='Rotondità', colore='grigio', icona='rotondita', gruppo='morbidezza',
  che_cose="È l'effetto tattile più o meno avvolgente, talvolta viscoso, che il vino genera scorrendo sulla superficie della lingua.", u='4.4-001',
  come="Concentrati sul passaggio del vino e cogline il tratto carezzevole e vellutato, l'avvolgenza, la setosità: quasi una sorta di oleosità che conquista il palato.", uc='4.4-010',
  sapere=[("Per ottenere pienezza e avvolgenza è fondamentale un'uva perfettamente matura, qualunque sia la categoria.", '4.4-007,008')],
  legami=[('dolcezza', "Nel pastoso la rotondità è sostenuta anche dall'effetto della dolcezza.", '4.4-024'),
          ('effervescenza-gusto', "L'energia carbonica smorza la percezione delle componenti morbide.", '4.8-009')],
  serie=[dict(id='rotondita', titolo='', termini=[
   T('poco-morbido', 'Poco morbido', "Della rotondità si percepisce solo una sfumatura, sottile e fugace.", "Vini molto poveri di struttura, per scelta produttiva o per territori non vocati; talvolta un'eccessiva presenza di durezze.", '4.4-012..014'),
   T('mod-morbido', 'Moderatamente morbido', "La morbidezza si riconosce chiaramente, ma non emerge nell'insieme.", "Vini semplici di pronto consumo, oppure grandi rossi o bianchi all'inizio del percorso evolutivo.", '4.4-015,016'),
   T('morbido', 'Morbido', "Rotondità netta, che gli altri effetti gustativi, pur evidenti, non coprono.", "Tutti i vini da uve a piena maturità e buona parte di quelli arrivati alla maturità organolettica.", '4.4-017,018'),
   T('vellutato', 'Vellutato', "Morbidezza rimarchevole: vino suadente, con una scorrevolezza serica, carezzevole e avvolgente.", "Vini strutturati e longevi nella loro maturità, parte dei liquorosi, vini da uve surmature.", '4.4-020,022,023', "Raro: spumanti da lunghissime evoluzioni, con l'effervescenza ormai sottile.", '7.5.3-011', 1),
   T('pastoso', 'Pastoso', "Netta rotondità sostenuta anche dall'effetto della dolcezza, marcato e quasi impastante.", "Notevole presenza glicerica e zuccherina: le versioni più concentrate da muffa nobile e i liquorosi da appassimento al sole.", '4.4-024..026', "Impossibile da cogliere: l'anidride carbonica ha un'azione contrapposta.", '7.5.3-013', 1)])]),
 dict(id='sapidita', titolo='Sapidità', colore='grigio', icona='sapidita', gruppo='durezza',
  che_cose="È la saporosità del vino, un risultato d'insieme a cui contribuiscono le sostanze sapide, il vitigno, l'ambiente e la maturità dell'uva.", u='4.7-001,003,004',
  come="È una microsensazione, quindi sensibile all'influenza delle altre: ci si riferisce alla saporosità/gustosità complessiva del vino.", uc='4.7-014,016',
  sapere=[("L'amaro non compare nella scheda perché nel vino non è una sensazione costante.", '4.7-023'),
          ("La percezione salina diventa negativa se è eccessiva e sfuma nell'amaro.", '4.7-047')],
  legami=[('rotondita', "Le morbidezze, percezioni opposte, possono influenzare ciò che si avverte.", '4.7-015'),
          ('acidita', "Percezione affine: può modificare la sapidità avvertita.", '4.7-015'),
          ('effervescenza-gusto', "L'energia carbonica rafforza le sostanze sapide.", '4.8-008')],
  serie=[dict(id='sapidita', titolo='', termini=[
   T('poco-sapido', 'Poco sapido', "Si coglie solo una sfumatura leggera di saporosità.", "Indica un vino piuttosto semplice e ordinario.", '4.7-036,037'),
   T('mod-sapido', 'Moderatamente sapido', "Saporosità più chiara e riconoscibile, pur contenuta, con una delicata gradevolezza.", "", '4.7-038,039'),
   T('sapido', 'Sapido', "Percezione netta, decisa e invitante.", "", '4.7-040'),
   T('saporito', 'Saporito', "Saporosità particolarmente pronunciata.", "Elemento distintivo dei vini di grande personalità, che richiamano al continuo assaggio.", '4.7-041,042'),
   T('salato', 'Salato', "Livello raro, in cui la sensazione salina domina nettamente.", "Particolari combinazioni varietali e pedoclimatiche, Vin Jaune dello Jura, lunghe evoluzioni ossidative come il Marsala Vergine.", '4.7-043..046')])]),
 dict(id='effervescenza-gusto', titolo='Effervescenza', colore='verde', icona='bollicine', nota='solo spumanti e frizzanti', tipo='mosso', gruppo='durezza',
  che_cose="È la percezione tattile che rivela l'anidride carbonica: da un leggero pizzicore a un carattere quasi pungente, come tanti spilli sulla superficie della lingua.", u='4.8-001,003,004',
  come="Descrivila negli assaggi successivi al primo sorso, quando le papille si sono abituate a questa energia.", uc='7.5-013,014',
  sapere=[("Per spumanti e frizzanti è un elemento fondamentale: contribuisce a caratterizzarne la piacevolezza gustativa.", '4.8-011')],
  legami=[('acidita', "Agisce in sinergia con acidità, sostanze sapide, eventuali tannini e amaricante, e li rafforza.", '4.8-008'),
          ('rotondita', "Smorza la percezione delle componenti morbide.", '4.8-009'),
          ('equilibrio', "Nei frizzanti e negli spumanti dominano le durezze: la presenza del gas pesa molto sull'equilibrio.", '7.5.10-003,004')],
  serie=[dict(id='effervescenza-gusto', titolo='', termini=[
   T('delicata', 'Delicata', "Simile a un leggerissimo formicolio.", "Frizzanti con minima anidride carbonica, con residuo zuccherino o alto tenore alcolico.", '4.8-014,015'),
   T('moderata', 'Moderata', "Un chiaro formicolio, senza particolare evidenza, integrato con le altre componenti.", "La maggior parte dei frizzanti; più raramente spumanti con lunghissime evoluzioni.", '4.8-016..019'),
   T('vivace', 'Vivace', "Pizzicore netto, stuzzicante e piacevole, ben integrato nell'insieme.", "Spumanti di particolare struttura o con lunghe maturazioni sui lieviti.", '4.8-020..022'),
   T('esuberante', 'Esuberante', "Pizzicore potente e marcato, in gradevole sinergia con le altre percezioni.", "Spumanti giovani, o prodotti in cui il piacevole apporto acido-salino è caratterizzante.", '4.8-024..026'),
   T('incisiva', 'Incisiva', "Percezione aggressiva e pungente, che domina su tutte le altre. Raramente è gradevole nell'insieme.", "Spumanti molto vicini alla data di sboccatura. In altri casi potrebbe non essere positiva.", '4.8-027..031')])]),
 dict(id='intensita-gusto', titolo='Intensità', colore='grigio', icona='intensita',
  che_cose="È il vigore e la stratificazione sensoriale del vino al momento dell'assaggio: la potenza e l'energia delle percezioni nel loro insieme.", u='4.9-001,002,008',
  come="Fai scorrere il vino nel cavo orale e poi premi con la lingua: cogli insieme sensazioni tattili, gustative e aromi percepiti per via retronasale.", uc='4.9-003..005',
  sapere=[("I tre termini sono gli stessi dell'esame olfattivo.", '4.9-009')],
  legami=[('qualita-gusto', "È uno dei parametri oggettivi della qualità gusto-olfattiva.", '4.13-004'),
          ('intensita-olfattiva', "Stessa scala, ma lì si misura la potenza del profumo.", '3.4-001')],
  serie=[dict(id='intensita-gusto', titolo='', termini=[
   T('gi-moderato', 'Moderatamente intenso', "Ingresso in bocca contenuto, delicato, senza particolare forza.", "Vini di differenti tipologie, piuttosto semplici e da consumare in gioventù.", '4.9-010..012'),
   T('gi-intenso', 'Intenso', "Impatto complessivo ricco e incisivo, anche negli aromi.", "Caratteristica ottimale per i vini di spiccata personalità.", '4.9-013,014'),
   T('gi-molto', 'Molto intenso', "Impressione rara: la massima forza che un vino esprime.", "Alcune componenti sono particolarmente marcate e vigorose, sostenute dalla profondità degli aromi retronasali.", '4.9-015..017')])]),
 dict(id='struttura', titolo='Struttura', colore='grigio', icona='struttura',
  che_cose="È la \"solidità\", o consistenza tattile, del vino. Aumenta quanto più la base acquosa si arricchisce di componenti.", u='4.10-001,003',
  come="\"Mastica\" il vino: la lingua lo spinge e lo preme contro la volta del palato, e senti una maggiore o minore resistenza.", uc='4.10-010..012',
  sapere=[("L'estratto secco, cioè l'insieme delle sostanze non volatili, è tra 16 e 22 g/l nei bianchi e nei rosé, tra 20 e 30 g/l nei rossi.", '4.10-006,007')],
  legami=[('consistenza', "Può confermare la consistenza riscontrata all'esame visivo.", '4.10-004'),
          ('dolcezza', "Alla percezione di robustezza può concorrere la presenza zuccherina.", '4.10-021'),
          ('qualita-gusto', "È uno dei parametri oggettivi della qualità gusto-olfattiva.", '4.13-004')],
  serie=[dict(id='struttura', titolo='', termini=[
   T('medio-corpo', 'Di medio corpo', "Rilievo e spessore liquido si percepiscono in misura delicata-media.", "La maggior parte dei vini da breve o discreta evoluzione e numerosi frizzanti e spumanti.", '4.10-014..016'),
   T('corpo-pieno', 'Di corpo pieno', "Percezione \"solida\" netta: sembra quasi di masticare qualcosa.", "Vini strutturati, soprattutto rossi, anche fermentati o maturati in legno, che possono evolvere.", '4.10-017,018', "Tra gli spumanti non è frequente.", '7.5.9-004'),
   T('robusto', 'Robusto', "Alla pressione palatale si nota una distinta resistenza, che accresce ancora la \"solidità\".", "Rossi di particolare ricchezza, vini da uve appassite o da muffa nobile, fortificati.", '4.10-019,020', "Di norma non appartiene a queste tipologie; eccezioni possibili dalla spumantizzazione di vini dolci.", '7.5.9-007,008', 1)])]),
 dict(id='equilibrio', titolo='Equilibrio', colore='rosa', icona='equilibrio', bilancia=[
   ('freddo', 'Servizio più freddo', 'durezza', "Con temperature piuttosto basse si rafforzano le componenti dure.", '4.1-027'),
   ('caldo', 'Servizio più caldo', 'morbidezza', "Con temperature più elevate emergono le morbidezze. L'acidità non cambia, ma può esserne mascherata.", '4.1-028..030'),
   ('gas', 'Anidride carbonica', 'durezza', "Rafforza le durezze e smorza le componenti morbide: lo stesso effetto di una bassa temperatura di servizio.", '4.8-007..010')],
  che_cose="È ciò che risulta dal rapporto tra le varie componenti del vino e definisce la gradevolezza dell'assaggio. Ogni voce si esprime ben rapportata alle altre, rispetto alla categoria.", u='4.11-001,002',
  come="Confronta il vino con quelli della stessa categoria già assaggiati e rendi la piacevolezza il più possibile oggettiva.", uc='4.11-013..015,020',
  sapere=[("Può cambiare nel tempo: un rosso strutturato può diventare più gradevole, un novello dà il meglio appena immesso sul mercato.", '4.11-021,024..027'),
          ("È una delle voci che più contribuiscono alla qualità gusto-olfattiva.", '4.11-018')],
  legami=[('armonia', "Un vino privo di un significativo equilibrio difficilmente si potrà definire armonico.", '5.2-015'),
          ('qualita-gusto', "È tra i parametri oggettivi della qualità gusto-olfattiva.", '4.13-004')],
  serie=[dict(id='equilibrio', titolo='', termini=[
   T('poco-equilibrato', 'Poco equilibrato', "Al vino, per qualche motivo, manca la piacevolezza. È una condizione negativa.", "Può dipendere dalla dominanza di qualche componente o da anomale alterazioni.", '4.11-029,030', "Per esempio, l'effervescenza energizza troppo l'acidità: come agrumi ancora aspri.", '7.5.10-006,007'),
   T('med-equilibrato', 'Mediamente equilibrato', "La piacevolezza è discreta o buona.", "Se dipende dalla presenza di durezze, il vino potrebbe evolvere positivamente nel tempo.", '4.11-031,032', "L'anidride carbonica avvalora la freschezza: come agrumi giustamente maturi.", '7.5.10-008,009'),
   T('equilibrato', 'Equilibrato', "La piacevolezza è ottima, o addirittura eccellente, rispetto alla tipologia. L'insieme è ricco e invitante.", "Vi concorrono tutte le componenti.", '4.11-033,034', "L'energia gassosa dà valore alla sapidità: come agrumi canditi o in marmellata.", '7.5.10-010,011')])]),
 dict(id='persistenza', titolo='Persistenza', colore='grigio', icona='persistenza',
  che_cose="È il tempo che passa dalla deglutizione, o dall'espulsione, alla fine dei riconoscimenti tattili, saporiferi e soprattutto degli aromi retronasali.", u='4.12-001,004',
  come="Verso la fine dell'assaggio espira a bocca chiusa e intanto conta i secondi, fino a quando non riconosci più l'insieme delle sensazioni.", uc='4.12-005,006',
  sapere=[("Conta l'insieme, non un singolo stimolo: se frutta e fiori scompaiono e restano solo le spezie, la persistenza è finita.", '4.12-012,014,015'),
          ("Se compaiono sentori nuovi si parla di \"ritorno aromatico\", che non entra nel conteggio.", '4.12-016..018')],
  legami=[('qualita-gusto', "È tra i passaggi che incidono maggiormente sul valore. Si considera anche la piacevolezza di ciò che permane.", '4.12-002,003')],
  serie=[dict(id='persistenza', titolo='', termini=[
   T('mod-persistente', 'Moderatamente persistente', "L'insieme dura meno di 9 secondi.", "La maggior parte dei vini di delicata o media struttura.", '4.12-020,021'),
   T('persistente', 'Persistente', "L'insieme continua da 10 a 14 secondi.", "Vini di particolare pregio e personalità. Nelle categorie più semplici è un elemento distintivo.", '4.12-023..025'),
   T('molto-persistente', 'Molto persistente', "L'insieme resiste oltre 14 secondi.", "Frequente nei fortificati, nei vini a maturazione ossidativa e nelle vendemmie tardive con botrite. Altrove è segno di vini di assoluto valore.", '4.12-026..028', "Per gli spumanti è una definizione piuttosto rara.", '7.5.11-007')])]),
 dict(id='qualita-gusto', titolo='Qualità gusto-olfattiva', colore='rosso', icona='qualita',
  che_cose="È un giudizio di sintesi e di valore sull'esame gusto-olfattivo.", u='4.13-001',
  come="Metti insieme i parametri oggettivi (intensità, struttura, equilibrio, persistenza) e quelli soggettivi, cioè l'esperienza: eleganza, carattere, espressività, attrattiva, tipicità.", uc='4.13-003,004,020..022',
  sapere=[("Stessa descrizione, valore diverso: \"moderatamente persistente\" vale ottimo in un rosé vinificato in acciaio, buono nella migliore delle ipotesi in un rosso strutturato maturato in legno.", '4.13-013..017')],
  legami=[('intensita-gusto', "Parametro oggettivo.", '4.13-004'), ('struttura', "Parametro oggettivo.", '4.13-004'),
          ('equilibrio', "Parametro oggettivo.", '4.13-004'), ('persistenza', "Parametro oggettivo.", '4.13-004'),
          ('qualita-complessiva', "Riunisce in una sintesi ciò che il sorso fa percepire e confluisce nel valore complessivo.", '5.3-003,006')],
  serie=[dict(id='qualita-gusto', titolo='', termini=qualita('qg', [
   ('accettabile', 'Accettabile', "Espressività e carattere mancano o sono poco più che sufficienti. Nessun difetto, ma il vino è banale e privo di connotazione.", "", '4.13-025,026'),
   ('buono', 'Buono', "I requisiti oggettivi e soggettivi sono quelli attesi per gradevolezza.", "Nella positività e nella norma della tipologia.", '4.13-027'),
   ('distinto', 'Distinto', "Nella categoria si fa notare rispetto ai precedenti per maggior incisività e persistenza.", "", '4.13-028'),
   ('ottimo', 'Ottimo', "Intensità e persistenza elevate, sostenute da spiccata ed equilibrata piacevolezza e personalità.", "", '4.13-029'),
   ('eccellente', 'Eccellente', "Grande carattere, esemplare piacevolezza, pregevole eleganza e lunga persistenza.", "È un vino che si fa ricordare.", '4.13-030..032')]))]),
]

FINALI = [
 dict(id='stato', titolo='Stato evolutivo', colore='grigio', icona='evoluzione',
  che_cose="È il momento del percorso evolutivo in cui si trova il vino in esame.", u='5.1-001',
  come="Raccogli gli indizi di tutte le fasi: tonalità del colore, consistenza, profumi, rapporto tra le componenti al gusto. Poi scegli il termine ottimale tra pronto e maturo.", uc='5.1-002..006,020,024,028,042',
  sapere=[("Il percorso è una parabola: più lenta è l'ascesa, più a lungo la maturità potrebbe conservarsi.", '5.1-054,055'),
          ("Fuori dalla scheda ci sono altri due termini: acerbo, per il vino ancora poco espressivo o spigoloso, e vecchio, per quello oltre il culmine, in fase ormai negativa.", '5.1-062,064,067')],
  legami=[('colore', "Un netto verdolino non è segno di maturità; oro e aranciato non indicano un vino ancora inespresso.", '5.1-007,008'),
          ('tannicita', "Evolvendo, l'effetto astringente si riduce.", '5.1-034,035'),
          ('dolcezza', "Nei vini dolci la dolcezza tende, nel tempo, a farsi meno evidente.", '5.1-036')],
  serie=[dict(id='stato', titolo='', termini=[
   T('pronto', 'Pronto', "Buona espressività e piacevolezza: si può già apprezzare, ma conserva margini di miglioramento.", "Il vino trarrà giovamento da un'ulteriore attesa.", '5.1-043,044'),
   T('maturo', 'Maturo', "Il momento di massima espressività sensoriale e di valore organolettico: è l'apice, indipendentemente dall'età.", "Si può mantenere per un tempo variabile. Certi vini lo sono già all'immissione al consumo, ad altri servono anni o decenni.", '5.1-045..047,052,053')])]),
 dict(id='armonia', titolo='Armonia', colore='rosa', icona='armonia',
  che_cose="È una proporzionata concordanza tra tutte le fasi della degustazione, che si fondono ed esaltano l'una con l'altra, senza dissonanze.", u='5.2-001,002',
  come="Verifica se vista, olfatto e gusto si confermano a vicenda, sempre rispetto alla categoria di appartenenza del vino.", uc='5.2-003,005',
  sapere=[("In un vino a maturazione filmogena il colore oro fa attendere una dolcezza che al gusto non c'è: non è un difetto, ma una peculiarità della tipologia.", '5.2-006..011')],
  legami=[('equilibrio', "Senza un significativo equilibrio, un vino difficilmente si potrà definire armonico.", '5.2-015'),
          ('qualita-olfattiva', "Se manca la piacevolezza olfattiva o gusto-olfattiva, nell'insieme non può essere piena.", '5.2-014')],
  serie=[dict(id='armonia', titolo='', termini=[
   T('poco-armonico', 'Poco armonico', "Minima gradevolezza in una o più fasi, con una chiara mancanza di coerenza.", "", '5.2-018,019'),
   T('med-armonico', 'Mediamente armonico', "Adeguata coerenza tra le tre fasi e discreta o buona gradevolezza, senza una spiccata distinzione.", "", '5.2-020..022'),
   T('armonico', 'Armonico', "Perfetta corrispondenza tra i diversi passaggi della degustazione e particolare piacevolezza.", "", '5.2-023,024')])]),
 dict(id='qualita-complessiva', titolo='Qualità complessiva', colore='rosso', icona='qualita',
  che_cose="È il valore complessivo del vino: considera l'insieme delle fasi visiva, olfattiva e gusto-olfattiva.", u='5.3-001',
  come="Fai una valutazione d'insieme che medi tutti i passaggi, compresi l'aspetto e la sua attrattiva, in riferimento a tipologia, modello e categoria.", uc='5.3-006..008',
  sapere=[("Un solo pregio non basta: per arrivare all'eccellenza tutte le fasi precedenti devono essere ai massimi livelli.", '5.3-011,012'),
          ("Olfatto e gusto possono avere qualità differenti nello stesso vino.", '5.3-004')],
  legami=[('qualita-olfattiva', "Quanto vale l'esame olfattivo.", '5.3-002'), ('qualita-gusto', "Il pregio di ciò che il sorso fa percepire.", '5.3-003')],
  serie=[dict(id='qualita-complessiva', titolo='', termini=qualita('qc', [
   ('accettabile', 'Accettabile', "Tecnicamente corretto, ma senza personalità ed espressività distinguibili: risulta banale.", "", '5.3-017,018'),
   ('buono', 'Buono', "Rappresenta pienamente la tipologia, con buona gradevolezza, carattere e identificabilità.", "", '5.3-019,020'),
   ('distinto', 'Distinto', "Vino invitante e rappresentativo, dall'espressione ben definita: si distingue per ricchezza ed eleganza.", "", '5.3-021,022'),
   ('ottimo', 'Ottimo', "Tutti i parametri si manifestano in maniera elevata, con spiccata personalità ed espressività.", "", '5.3-023,024'),
   ('eccellente', 'Eccellente', "I massimi livelli della categoria: attraente alla vista, raffinato e vario all'olfatto, ricco, piacevole e persistente al gusto.", "Incide nella memoria del degustatore.", '5.3-025..029')]))]),
]

SCHEDA = dict(
 titolo='Scheda analitico-descrittiva del vino', ente='Associazione Italiana Sommelier',
 che_cose="È il modulo con cui, grazie a una terminologia appropriata, si racconta ciò che i sensi avvertono mentre si degusta. I termini sono riuniti in scale: alcuni descrivono, altri indicano il livello di una sensazione.", u='1.3-001..005',
 sapere=[("Cinque voci chiamano in gioco l'esperienza di chi degusta: qualità olfattiva, qualità gusto-olfattiva, equilibrio, armonia e qualità complessiva. Si giudicano in riferimento a tipologia, modello e soprattutto categoria del vino.", '1.3-007..011'),
         ("Mettere un termine al posto di un altro può penalizzare o enfatizzare il profilo del vino: per questo i termini vanno conosciuti e memorizzati.", '1.5-002,004')],
 legenda=[('rosa', 'equilibrio e armonia'), ('rosso', 'le tre qualità'), ('viola', 'consistenza'), ('verde', 'effervescenza'), ('grigio', 'tutte le altre voci')], legenda_u='8.1-002',
 parti=[
  dict(id='visivo', titolo='Esame visivo', icona='occhio', u='2.1-001,002',
   che_cose="È il racconto, cromatico e fisico, di quanto appare nel calice: in sintesi, l'aspetto del vino.",
   come="Osserva il vino in trasparenza, con una luce il più possibile simile a quella del giorno e su piani di appoggio bianchi: per trasparenza l'acutezza visiva è nettamente superiore che per riflessione.", uc='2.1-006,007,011,014',
   sapere=[("Uno sfondo color panna riflette solo il 60% delle radiazioni luminose, uno sfondo bianco l'80%.", '2.1-015,016')], voci=VISIVO),
  dict(id='olfattivo', titolo='Esame olfattivo', icona='naso', u='3.1-001,008',
   che_cose="È la fase in cui si colgono i profumi, cioè gli effluvi gradevoli di una sostanza. È quella che affascina di più, ed è anche la più complessa.",
   come="Fai inspirazioni brevi e distanziate, allontanando ogni volta il calice. Puoi alternare le narici. Così si evita di affaticare i recettori.", uc='3.2-030,034,035',
   sapere=[("Un profumo si riconosce solo se è già stato conosciuto e memorizzato.", '3.1-031'),
           ("L'olfatto è anche una barriera: coglie anomalie e difetti prima dell'assaggio.", '3.2-039,040')], voci=OLFATTIVO),
  dict(id='gusto', titolo='Esame gusto-olfattivo', icona='bocca', u='4.1-004..006',
   che_cose="Non riguarda solo il gusto: comprende gli aromi percepiti per via retronasale e le percezioni tattili. L'insieme si chiama sapore, o flavour.",
   come="Prendi 10-12 ml di vino, circa un cucchiaio da tavola. Fallo entrare lentamente, scorrere sulla lingua, trattienilo e quasi masticalo mescolandolo con l'aria.", uc='4.1-057..062',
   sapere=[("Le morbidezze sono dolcezza, percezione pseudocalorica e rotondità. Le durezze sono acidità, astringenza, salato, pizzicore e amaro. Ogni gruppo maschera l'altro.", '4.1-018,020,024'),
           ("A temperature basse si rafforzano le durezze, a temperature più alte emergono le morbidezze.", '4.1-027,028')], voci=GUSTO),
  dict(id='finali', titolo='Considerazioni finali', icona='considerazioni', u='5.0-001,002',
   che_cose="È la valutazione che chiude la degustazione e tiene conto di tutte e tre le fasi: visiva, olfattiva e gusto-olfattiva.",
   come="Considera lo stato evolutivo e la coerenza di espressione del vino, poi esprimi il giudizio sulla qualità complessiva.", uc='5.0-002',
   sapere=[("Ogni categoria ha un proprio massimo livello di valore, che può non essere allineato a quello di un'altra.", '5.3-014,015')], voci=FINALI),
 ])

INTESTA = '''/* Dati della scheda di degustazione. GENERATO da tools/scheda_dati.py: non modificare a mano.

   window.AIS_SCHEDA = {
     titolo, ente, che_cose, par, u, ch, sapere, legenda:[{colore, voci}],
     parti: [ PARTE ] }
   PARTE = { id, titolo, icona, che_cose, come, ch, par, u, uc, sapere, voci:[ VOCE ] }
   VOCE  = { id, titolo, colore:"grigio|rosa|rosso|viola|verde", icona, che_cose, come, ch, par, u, uc, sapere, legami, serie:[ SERIE ],
             nota?      "solo vini fermi" | "solo spumanti e frizzanti"  (come sulla scheda)
             tipo?      "fermo" | "mosso": la voce vale solo per quel tipo di vino
             gruppo?    "morbidezza" | "durezza" (esame gusto-olfattivo)
             bilancia?  [ { id, t, lato:"morbidezza|durezza", txt, ch, par, u } ]  che cosa sposta l'equilibrio
             multipla?  true: si possono scegliere più termini (descrittori) }
   SERIE = { id, titolo, termini:[ TERMINE ], che_cose?, ch?, par?, u?, vino?:"bianco|rose|rosso", etichetta? }
             ogni voce ha almeno una serie; "titolo" vuoto = scala unica della voce
   TERMINE = { id, t, def, quando ("" se le fonti non danno esempi), ch, par, u, tinta? (indicativa), sp? }
   sp     = { txt, ch, par, u, raro? }   che cosa dice il capitolo sui frizzanti e gli spumanti;
             raro = eccezione, segno negativo o termine non previsto in quei vini
   sapere = [ { txt, ch, par, u } ]      legami = [ { voce, txt, ch, par, u } ]
   ch, par, u = capitolo, paragrafo e unità da cui deriva la spiegazione; uc = unità di "come si valuta". */
'''


# ---------------------------------------------------------------- costruzione
def carica():
    ind, testi = {}, {}
    for f in sorted(os.listdir(DATA)):
        m = re.match(r'ch-(V2_\w+)\.js$', f)
        if not m:
            continue
        s = open(os.path.join(DATA, f), encoding='utf8').read()
        h = json.loads(re.search(r'\]\s*=\s*(\{.*\})\s*;?\s*$', s, re.S).group(1))['html']
        for sec in LH.fromstring('<div>' + h + '</div>').findall('section'):
            for e in sec.iter():
                if e.get('data-u'):
                    for u in e.get('data-u').split(','):
                        ind.setdefault(u, []).append((m.group(1), sec.get('id')))
                        testi[u] = testi.get(u, '') + ' ' + e.text_content()
    return ind, testi


def espandi(s):
    out, pre = [], None
    for x in s.split(','):
        if '-' in x:
            pre, x = x.split('-')
        a, _, b = x.partition('..')
        for n in range(int(a), int(b or a) + 1):
            out.append('V2.%s-%03d' % (pre, n))
    return out


def main():
    ind, testi = carica()
    err, parole = [], []

    def rif(o, s, *txt, dove=''):
        us = espandi(s)
        for u in us:
            if u not in ind:
                err.append('%s: unità inesistente %s' % (dove, u))
                return
        num = us[0][3:].split('-')[0]
        att = 'v2-p' + num.replace('.', '-')
        posti = ind[us[0]]
        ch, par = next((p for p in posti if p[1] == att), posti[0])
        for u in us:
            if all(p[1] != par for p in ind[u]):
                err.append('%s: %s non è in %s' % (dove, u, par))
        o['ch'], o['par'], o['u'] = ch, par, us
        verifica(dove, us, *txt)

    def verifica(dove, us, *txt):
        norm = lambda t: set(re.findall(r'[a-zàèéìòù]{5,}|\d+(?:,\d+)?', t.lower()))
        fonte = norm(' '.join(testi.get(u, '') for u in us))
        rad = {w[:5] for w in fonte}
        fuori = [w for w in norm(' '.join(txt)) if w[:5] not in rad and w not in fonte]
        if fuori:
            parole.append('%s [%s]: %s' % (dove, us[0], ', '.join(sorted(fuori))))

    def comune(o, dove):
        o['sapere'] = [dict(txt=t, _u=u) for t, u in o.get('sapere', [])]
        for x in o['sapere']:
            rif(x, x.pop('_u'), x['txt'], dove=dove + '/sapere')
        rif(o, o['u'], o['che_cose'], dove=dove)
        if o.get('uc'):
            uc = espandi(o['uc'])
            err.extend('%s: unità inesistente %s' % (dove, u) for u in uc if u not in ind)
            verifica(dove + '/come', uc, o['come'])
            o['uc'] = uc

    S = SCHEDA
    comune(S, 'scheda')
    err.extend('legenda' for u in espandi(S.pop('legenda_u')) if u not in ind)
    S['legenda'] = [dict(colore=c, voci=v) for c, v in S['legenda']]
    voci = [v for p in S['parti'] for v in p['voci']]
    ids = [v['id'] for v in voci]
    tid = []
    for p in S['parti']:
        comune(p, p['id'])
    for v in voci:
        comune(v, v['id'])
        v['legami'] = [dict(voce=a, txt=t, _u=u) for a, t, u in v['legami']]
        for l in v['legami']:
            if l['voce'] not in ids:
                err.append('legame ignoto ' + l['voce'])
            rif(l, l.pop('_u'), l['txt'], dove=v['id'] + '/legame ' + l['voce'])
        if 'bilancia' in v:
            v['bilancia'] = [dict(id=i, t=t, lato=l, txt=x, _u=u) for i, t, l, x, u in v['bilancia']]
            for b in v['bilancia']:
                rif(b, b.pop('_u'), b['txt'], dove='bilancia/' + b['id'])
        for s in v['serie']:
            if s.get('u'):
                rif(s, s['u'], s['che_cose'], dove=s['id'])
            for t in s['termini']:
                tid.append(t['id'])
                rif(t, t['u'], t['def'], t['quando'], dove=t['id'])
                if 'sp' in t:
                    rif(t['sp'], t['sp']['u'], t['sp']['txt'], dove=t['id'] + '/sp')
    doppi = {x for x in ids + tid if (ids + tid).count(x) > 1}
    if doppi:
        err.append('id doppi: %s' % doppi)
    js = INTESTA + 'window.AIS_SCHEDA = ' + json.dumps(S, ensure_ascii=False, separators=(',', ':')) + ';\n'
    if re.search('[\u2014\u00b7]', js):
        err.append('caratteri vietati')
    if '--parole' in sys.argv:
        print('\n'.join(parole))
    if err:
        print('ERRORI:\n' + '\n'.join(err))
        sys.exit(1)
    open(os.path.join(DATA, 'scheda.js'), 'w', encoding='utf8').write(js)
    print('scheda.js: %d parti, %d voci, %d serie, %d termini, %d byte' % (len(S['parti']), len(voci), sum(len(v['serie']) for v in voci), len(tid), len(js.encode())))


main()
