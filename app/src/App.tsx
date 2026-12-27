import { ReadingPreparation,type ReaderSession,type ReaderSave,type ReaderShared } from './features/ReadingPreparation';
import { inlineReaderBack } from './lib/inlineReader';
import { AppHeader,BottomNavigation,HomePanel,Hub,ThemeSelector,type PremiumArea } from './premium';
import { Compass,Network,LibraryBig,BookOpenCheck,UserRound } from 'lucide-react';
import { ImageAnalysis } from './features/ImageAnalysis';
import { Connections } from './features/Connections';
import { carregarChavesSeguras,salvarChavesSeguras } from './lib/credenciais';
import { ouvirCompartilhamentos,abrirJwLibrary } from './lib/shareInbox';
import { CHAVES_VAZIAS } from './lib/nucleo';
import { VoiceTraining } from './features/VoiceTraining';
import { SpeechLab } from './features/SpeechLab';
import { AssistantScreen } from './features/Assistant';
import { MeetingMode } from './features/MeetingMode';
import { LibraryScreen } from './features/Library';
import { GemsScreen } from './features/Gems';
import type { StudyResult } from './lib/studyEngine';
import { stylePrompt,StyleScreen } from './features/Style';
import { MeetingEditor,ArticleEditor } from './features/MeetingEditor';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Share } from '@capacitor/share';
import {
  BookOpen,
  Bookmark,
  Camera,
  Check,
  ChevronLeft,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileUp,
  Eye,
  EyeOff,
  Gem,
  ImagePlus,
  Link2,
  Loader2,
  Bell,
  ChevronRight,
  Download,
  Eraser,
  ListChecks,
  MessageSquareText,
  Mic,
  Pause,
  Play,
  KeyRound,
  RefreshCw,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Square,
  Timer,
  Trash2,
  Upload,
  Volume2,
  TriangleAlert,
} from 'lucide-react';
import type { Parte } from './data/semana';
import {
  detectarProvedor,
  ErroGeracao,
  gerarComentario,
  gerarJoias,
  gerarTresComentarios,
  httpDoAparelho,
  linkOficialValido,
  temChave,
  type Chaves,
} from './lib/api';
import { obterSemana, semanaEmbutida, chaveSemana, urlProgramacaoOficial, type SemanaDados } from './lib/semanaAuto';
import {
  materialDoGrupo,
  obterArtigo,
  parteIdDoGrupo,
  tituloDoGrupo,
  type ArtigoEstudo,
  type GrupoEstudo,
} from './lib/artigo';
import { analisarEstilo, gravarApagarAprendizado, lerApagarAprendizado } from './lib/estilo';
import { exportarBackup, importarBackup, textoSemana, restaurarBackupDados } from './lib/backup';
import { estatisticasCache, limparCache } from './lib/cache';
import { falarTexto, iniciarGravacao, pararFala, pararGravacao, reconhecerFala, reproduzirGravacao } from './lib/voz';
import { agendarLembretes, pedirPermissaoNotificacoes } from './lib/lembretes';
import { compartilharArquivo, manterTelaAcesa } from './lib/aparelho';
import {
  gravarLembretes,
  gravarPrefs,
  gravarPreparacao,
  gravarSalvos,
  lerLembretes,
  lerPrefs,
  lerPreparacao,
  lerSalvos,
  maisParecido,
  resumosAnteriores,
  type ConfigLembretes,
  type ItemPreparacao,
  type Preparacao,
} from './lib/storage';
import { UpdatePrompt } from './components/UpdatePrompt';
import {
  checkForUpdate,
  FALLBACK_VERSION_NAME,
  getCurrentVersion,
  requestUpdatePrompt,
} from './lib/updateService';
import type { ComentarioTres, Conferencia, Joia, Modo, PedidoGerar, Resultado, ResultadoTres, Salvo } from './types';

type Tela = 'leitor' | 'inicio' | 'pesquisar' | 'perfil' | 'conexoes' | 'voz' | 'discursos' | 'assistente' | 'explorador' | 'estilo' | 'semana' | 'gerar' | 'joias' | 'foto' | 'salvos' | 'resultado' | 'tres' | 'preparar' | 'reuniao' | 'ajustes' | 'estudo';

interface Rascunho {
  modo: Modo;
  tema: string;
  link: string;
  contexto: string;
  titulo: string;
  parteId?: string;
}

const RASCUNHO_VAZIO: Rascunho = { modo: 'comentario', tema: '', link: '', contexto: '', titulo: '' };

function contarPalavras(texto: string): number {
  return texto.trim().split(/\s+/).filter(Boolean).length;
}

function tempoFalado(texto: string): string {
  const seg = Math.round((contarPalavras(texto) / 130) * 60);
  if (seg < 60) return `≈ ${seg} segundos falando`;
  return `≈ ${Math.floor(seg / 60)} min ${String(seg % 60).padStart(2, '0')} s falando`;
}

async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = texto;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      return true;
    } catch {
      return false;
    }
  }
}

async function compartilharTexto(titulo: string, texto: string): Promise<void> {
  try {
    await Share.share({ title: titulo, text: texto, dialogTitle: 'Compartilhar comentário' });
  } catch {
    await copiarTexto(texto);
  }
}

export default function App() {

  useEffect(()=>{try{for(const k of ['comenta-ai-artigos-v1'])localStorage.removeItem(k);for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i)||'';if(k.startsWith('comenta-ai-cache-v1:pagina:')||k.startsWith('comenta-ai-cache-v1:pesquisa:'))localStorage.removeItem(k)}}catch{/* no user content modified */}},[]);
  const [tela, setTela] = useState<Tela>('inicio');
  const [historico, setHistorico] = useState<Tela[]>([]);
  const [readerSession,setReaderSession]=useState<ReaderSession|null>(null);
  const [readerShared,setReaderShared]=useState<ReaderShared|null>(null);
  const [salvos, setSalvos] = useState<Salvo[]>(() => lerSalvos());
  const [chaves, setChaves] = useState<Chaves>({...CHAVES_VAZIAS});
  useEffect(()=>{let ativo=true;void carregarChavesSeguras().then(v=>{if(ativo)setChaves(v)}).catch(()=>{if(ativo)setAviso('Não consegui acessar as chaves protegidas. Verifique no Perfil.')});return()=>{ativo=false}},[]);
  const [rascunho, setRascunho] = useState<Rascunho>(RASCUNHO_VAZIO);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [salvoAtualId, setSalvoAtualId] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const [joiasGeradas, setJoiasGeradas] = useState<Joia[]>([]);
  const [joiasAviso, setJoiasAviso] = useState('');
  const [joiasPedidas, setJoiasPedidas] = useState(0);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  // Semana automática (item 1): começa na embutida e busca a oficial.
  const [semana, setSemana] = useState<SemanaDados>(() => semanaEmbutida());
  const [deslocamento, setDeslocamento] = useState(0);
  const [editaSemana,setEditaSemana]=useState(false);
  const [avisoSemana, setAvisoSemana] = useState('');
  const [carregandoSemana, setCarregandoSemana] = useState(false);
  // Preparar a reunião inteira (item 2).
  const [preparacao, setPreparacao] = useState<Preparacao | null>(() => lerPreparacao(semanaEmbutida().chave));
  const [preparando, setPreparando] = useState(false);
  const pararPreparacao = useRef(false);
  // Três comentários por pergunta (item 3).
  const [tres, setTres] = useState<ResultadoTres | null>(null);
  const [tresTitulo, setTresTitulo] = useState('');
  const [tresParteId, setTresParteId] = useState<string | undefined>(undefined);
  const [tresPedido, setTresPedido] = useState<PedidoGerar | null>(null);
  // Estudo de A Sentinela parágrafo por parágrafo: 3 comentários por grupo,
  // guardados por id do grupo para não perder ao navegar entre parágrafos.
  const [estudoTres, setEstudoTres] = useState<Record<string, ResultadoTres>>({});
  const [estudoGerandoGrupo, setEstudoGerandoGrupo] = useState<string | null>(null);

  const irPara = useCallback(
    (nova: Tela) => {
      setHistorico((h) => [...h, tela]);
      setTela(nova);
      setErro('');
      window.scrollTo(0, 0);
    },
    [tela],
  );

  useEffect(()=>{let stop: (()=>void)|undefined;let disposed=false;void ouvirCompartilhamentos(texto=>{
    if(!confirm('Receber esta referência ou texto compartilhado no Comenta Aí? O conteúdo será inserido como material informado por você.'))return;
    const url=texto.match(/https:\/\/[^\s<>"']+/)?.[0]||'';
    if(tela==='leitor'){setReaderShared({id:crypto.randomUUID(),text:texto,url:linkOficialValido(url)?url:undefined});return;}
    setRascunho({modo:'comentario',tema:texto.slice(0,6000),link:linkOficialValido(url)?url:'',contexto:'Material compartilhado por você.',titulo:'Referência compartilhada'});
    irPara('gerar');
  }).then(s=>{if(disposed)s();else stop=s}).catch(()=>undefined);return()=>{disposed=true;stop?.()}},[irPara]);
  const voltar = useCallback(() => {
    setHistorico((h) => {
      if (h.length === 0) return h;
      setTela(h[h.length - 1]);
      return h.slice(0, -1);
    });
    window.scrollTo(0, 0);
  }, []);

  // Botão voltar do Android navega dentro do app; na tela inicial, minimiza.
  useEffect(() => {
    const ouvinte = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if(tela==='leitor'){void inlineReaderBack().then(r=>{if(!r.canGoBack)voltar()},()=>voltar());return;}
      if (historico.length > 0) {
        voltar();
      } else if (!canGoBack) {
        void CapacitorApp.minimizeApp();
      }
    });
    return () => {
      void ouvinte.then((o) => o.remove());
    };
  }, [historico, voltar,tela]);

  useEffect(() => {
    try{gravarSalvos(salvos)}catch(e){setErro('Não foi possível salvar os dados no aparelho. Libere espaço e exporte um backup.')}
  }, [salvos]);

  // Busca a semana oficial ao abrir e ao trocar esta/próxima.
  const semanaRequest=useRef(0);
  const carregarSemana = useCallback(async (desloc: number) => {
    const req=++semanaRequest.current;
    setCarregandoSemana(true);
    try {
      const { semana: dados, aviso: avisoBusca } = await obterSemana(httpDoAparelho(), desloc);
      if(req!==semanaRequest.current)return; setSemana(dados);setPreparacao(lerPreparacao(dados.chave));
      setAvisoSemana(avisoBusca);
    } catch {
      setAvisoSemana('Não consegui buscar a semana nas fontes oficiais agora; mostrando a última semana conhecida.');
    } finally {
      if(req===semanaRequest.current)setCarregandoSemana(false);
    }
  }, []);

  useEffect(() => {
    void carregarSemana(deslocamento);
  }, [carregarSemana, deslocamento]);

  // Detecta a virada ISO ao voltar do segundo plano ou enquanto a tela está ativa.
  // Nenhum serviço de rede roda em background: a página oficial abre ao tocar.
  const semanaCalendario=useRef(chaveSemana(new Date()).chave);
  useEffect(()=>{
    let closed=false;let remove:(()=>void)|undefined;
    const refresh=()=>{if(document.hidden||closed)return;const atual=chaveSemana(new Date()).chave;
      if(atual!==semanaCalendario.current){semanaCalendario.current=atual;void carregarSemana(deslocamento);setAviso('Nova semana: programação oficial atualizada.');}};
    const timer=window.setInterval(refresh,30000);
    document.addEventListener('visibilitychange',refresh);
    void CapacitorApp.addListener('appStateChange',({isActive})=>{if(isActive)refresh()}).then(h=>{if(closed)void h.remove();else remove=()=>void h.remove()}).catch(()=>undefined);
    return()=>{closed=true;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);remove?.()};
  },[carregarSemana,deslocamento]);
  const abrirLeitor=useCallback((url:string,title='Estudo pessoal',partId?:string,category?:string)=>{
    if(!linkOficialValido(url)){setAviso('Informe um link oficial válido.');return;}
    setReaderSession({id:crypto.randomUUID(),url,title,week:semana.chave,partId,category});
    setReaderShared(null);
    if(tela!=='leitor')irPara('leitor');
  },[semana.chave,tela,irPara]);
  const abrirProgramacao=()=>abrirLeitor(urlProgramacaoOficial(semana.chave),'Programação da reunião');
  const abrirEstudoLeitor=()=>{const artigo=semana.fimSemana.find(p=>p.id==='estudo-sentinela');abrirLeitor(artigo?.fonteUrl||urlProgramacaoOficial(semana.chave),artigo?.titulo||'Estudo de A Sentinela',artigo?.id,'Comentários de A Sentinela')};
  // Todos os links oficiais das telas pessoais abrem a estação de estudo.
  useEffect(()=>{const handler=(e:MouseEvent)=>{if(e.defaultPrevented)return;const a=(e.target as HTMLElement|null)?.closest('a[href]') as HTMLAnchorElement|null;if(a&&linkOficialValido(a.href)){e.preventDefault();abrirLeitor(a.href,a.textContent?.trim()||'Estudo pessoal')}};
    document.addEventListener('click',handler);return()=>document.removeEventListener('click',handler)},[abrirLeitor]);

  // Estilo aprendido localmente (item 6) entra nos pedidos.
  const estilo = useMemo(
    () => analisarEstilo(salvos, lerApagarAprendizado() ?? undefined),
    [salvos],
  );

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(''), 3500);
    return () => clearTimeout(t);
  }, [aviso]);

  const preparados = useMemo(
    () => new Set(salvos.filter(s=>s.semanaChave===semana.chave).map((s) => s.parteId).filter(Boolean) as string[]),
    [salvos,semana.chave],
  );

  const abrirGeradorDaParte=(parte:Parte)=>abrirLeitor(parte.fonteUrl||urlProgramacaoOficial(semana.chave),parte.titulo,parte.id,parte.modo==='joias'?'Joias espirituais':parte.id==='estudo-sentinela'?'Comentários de A Sentinela':'Comentários');

  const gerar = async (
    pedido: PedidoGerar,
    titulo: string,
    parteId?: string,
    fonteOficial?: { titulo: string; url: string },
  ) => {
    if (!temChave(chaves)) {
      setAviso('Falta sua chave gratuita para gerar. Cole em Ajustes — ela fica só neste celular.');
      irPara('ajustes');
      return;
    }
    setGerando(true);
    setErro('');
    try {
      const bruto = await gerarComentario({ ...pedido, anteriores: resumosAnteriores(salvos), estilo: [estilo.guiaPrompt,stylePrompt()].filter(Boolean).join('\n') }, chaves);
      const r =
        fonteOficial && !bruto.base.fontes.some((f) => f.url === fonteOficial.url)
          ? {
              ...bruto,
              base: { ...bruto.base, fontes: [fonteOficial, ...bruto.base.fontes] },
              conferencia:
                bruto.conferencia && bruto.conferencia.alertas.length === 0 && bruto.conferencia.estado !== 'com-fontes'
                  ? {
                      estado: 'so-material' as const,
                      rotulo: 'Produzido com material informado por você. Consulte a fonte original.',
                      alertas: [] as string[],
                    }
                  : bruto.conferencia,
            }
          : bruto;
      setResultado(r);
      setSalvoAtualId(null);
      setRascunho((atual) => ({
        ...atual,
        titulo,
        parteId,
        modo: pedido.modo,
        tema: pedido.tema,
        link: pedido.link ?? '',
        contexto: pedido.contexto ?? atual.contexto,
      }));
      irPara('resultado');
    } catch (e) {
      if (e instanceof ErroGeracao && e.codigo === 'sem-chave') {
        setAviso(e.message);
        irPara('ajustes');
      } else {
        setErro(e instanceof Error ? e.message : 'Não consegui gerar agora. Tente de novo.');
      }
    } finally {
      setGerando(false);
    }
  };

  const salvarPesquisa=(r:StudyResult,categoria:string)=>{
    const novo:Salvo={id:crypto.randomUUID(),criadoEm:new Date().toISOString(),semanaChave:semana.chave,titulo:r.title,modo:'comentario',categoria,resultado:{versoes:{profunda:r.comment,curta:r.comment,natural:r.comment},base:{fontes:r.references.map(x=>({titulo:x.reference,url:x.sourceUrl})),textos:[],pontos:r.sections.map(s=>s.title+': '+s.text)},detalhes:[],avisoFontes:r.limitations.join(' '),modelo:'IA',conferencia:{estado:'so-material',rotulo:'Sugestão de IA; consulte as fontes originais',alertas:[]}},jaComentei:false};
    setSalvos(old=>[novo,...old]);setAviso('Salvo na biblioteca.');
  };

  const salvarDoLeitor=({draft,noteOnly}:ReaderSave):boolean=>{
    const recordId='leitor-'+draft.id+(noteOnly?'-nota':'-comentario');
    const anterior=salvos.find(s=>s.id===recordId);
    const r=draft.result;const text=noteOnly?draft.notes:r?.comment||'';
    if(!text.trim())return false;
    const novo:Salvo={id:recordId,criadoEm:anterior?.criadoEm||new Date().toISOString(),modificadoEm:new Date().toISOString(),
      semanaChave:draft.week,parteId:noteOnly?undefined:draft.partId,titulo:(noteOnly?'Nota — ':'')+(draft.reference||draft.question||draft.title),
      referencia:draft.reference||draft.question,modo:'comentario',categoria:noteOnly?'Anotações pessoais':draft.category,favorito:anterior?.favorito,etiquetas:anterior?.etiquetas,
      resultado:{versoes:{profunda:text,natural:text,curta:text},base:{fontes:[{titulo:draft.reference||draft.title,url:draft.url}],textos:[],pontos:noteOnly?[]:r?.sections.map(x=>x.title+': '+x.text)||[]},detalhes:[],avisoFontes:noteOnly?'Anotação pessoal.':r?.limitations.join(' ')||'',modelo:noteOnly?'manual':'IA',conferencia:noteOnly?undefined:{estado:'so-material',rotulo:'Sugestão de IA; confira a fonte original',alertas:[]}},
      jaComentei:anterior?.jaComentei||false,estadoReuniao:noteOnly?undefined:anterior?.estadoReuniao||'preparado'};
    const lista=[novo,...salvos.filter(s=>s.id!==recordId)];try{gravarSalvos(lista);setSalvos(lista);return true}catch{return false}
  };

  const salvarResultado = () => {
    if (!resultado) return;
    const novo: Salvo = {
      id: `${Date.now()}`,
      criadoEm: new Date().toISOString(),
      semanaChave: semana.chave,
      titulo: rascunho.titulo || 'Comentário',
      parteId: rascunho.parteId,
      modo: rascunho.modo,
      resultado,
      jaComentei: false,
    };
    setSalvos((s) => [novo, ...s]);
    setSalvoAtualId(novo.id);
    setAviso('Comentário salvo neste aparelho.');
  };

  // Várias joias de uma vez (pergunta aberta da leitura da semana).
  const gerarListaJoias = async (quantidade: number, extra: string, acrescentar: boolean) => {
    if (!temChave(chaves)) {
      setAviso('Falta sua chave gratuita para gerar. Cole em Ajustes — ela fica só neste celular.');
      irPara('ajustes');
      return;
    }
    setGerando(true);
    setErro('');
    try {
      const evitar = acrescentar
        ? joiasGeradas.map((j) => `${j.versiculo} — ${j.titulo}: ${j.comentario.slice(0, 180)}`)
        : [];
      const r = await gerarJoias(
        {
          quantidade,
          leitura: semana.leitura,
          extra,
          contexto: `Semana de ${semana.periodo}.`,
          anteriores: resumosAnteriores(salvos),
          evitar,
        },
        chaves,
      );
      setJoiasGeradas((atuais) => (acrescentar ? [...atuais, ...r.joias] : r.joias));
      setJoiasAviso(r.avisoFontes);
      setJoiasPedidas(acrescentar ? joiasGeradas.length + r.quantidadePedida : r.quantidadePedida);
      if (r.joias.length < r.quantidadePedida) {
        setAviso(
          `O modelo gratuito devolveu ${r.joias.length} de ${r.quantidadePedida} joias desta vez. Toque em "Gerar mais joias" para completar com outras, sem repetir.`,
        );
      }
    } catch (e) {
      if (e instanceof ErroGeracao && e.codigo === 'sem-chave') {
        setAviso(e.message);
        irPara('ajustes');
      } else {
        setErro(e instanceof Error ? e.message : 'Não consegui gerar agora. Tente de novo.');
      }
    } finally {
      setGerando(false);
    }
  };

  // Três comentários diferentes por parágrafo/pergunta (item 3).
  const gerarTres = async (pedido: PedidoGerar, titulo: string, parteId?: string, mais = false) => {
    if (!temChave(chaves)) {
      setAviso('Falta sua chave gratuita para gerar. Cole em Ajustes — ela fica só neste celular.');
      irPara('ajustes');
      return;
    }
    setGerando(true);
    setErro('');
    try {
      const evitar = mais && tres ? tres.comentarios.map((c) => c.texto.slice(0, 220)) : [];
      const r = await gerarTresComentarios(
        { ...pedido, anteriores: resumosAnteriores(salvos), estilo: [estilo.guiaPrompt,stylePrompt()].filter(Boolean).join('\n') },
        chaves,
        evitar,
      );
      setTres(mais && tres ? { ...r, comentarios: [...tres.comentarios, ...r.comentarios] } : r);
      setTresTitulo(titulo);
      setTresParteId(parteId);
      setTresPedido(pedido);
      if (!mais) irPara('tres');
      if (r.comentarios.length < 3) {
        setAviso(`O modelo gratuito devolveu ${r.comentarios.length} de 3 comentários desta vez. Toque em "Gerar mais" para completar sem repetir.`);
      }
    } catch (e) {
      if (e instanceof ErroGeracao && e.codigo === 'sem-chave') {
        setAviso(e.message);
        irPara('ajustes');
      } else {
        setErro(e instanceof Error ? e.message : 'Não consegui gerar agora. Tente de novo.');
      }
    } finally {
      setGerando(false);
    }
  };

  const salvarComentarioTres = (c: ComentarioTres, jaComentei = false) => {
    if (!tres) return;
    salvarTresGenerico(tres, c, tresTitulo, tresParteId, jaComentei);
    setAviso('Comentário salvo neste aparelho.');
  };

  const salvarTresGenerico = (
    resultadoTres: ResultadoTres,
    c: ComentarioTres,
    titulo: string,
    parteId: string | undefined,
    jaComentei = false,
  ) => {
    const novo: Salvo = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      criadoEm: new Date().toISOString(),
      semanaChave: semana.chave,
      titulo: `${titulo} — ${c.rotulo}: ${c.titulo}`,
      parteId,
      modo: 'comentario',
      resultado: {
        versoes: { profunda: c.texto, curta: c.texto, natural: c.texto },
        base: resultadoTres.base,
        detalhes: [],
        avisoFontes: resultadoTres.avisoFontes,
        modelo: resultadoTres.modelo,
        conferencia: c.conferencia,
      },
      jaComentei,
    };
    setSalvos((s) => [novo, ...s]);
    return novo;
  };

  // Estudo de A Sentinela: o material é o parágrafo oficial buscado no
  // aparelho; a fonte do artigo entra na base da pesquisa e, sem alertas,
  // o selo reconhece o apoio oficial do próprio parágrafo.
  const comFonteDoArtigo = (r: ResultadoTres, artigo: ArtigoEstudo): ResultadoTres => {
    const fonte = { titulo: `A Sentinela — “${artigo.titulo}” (Biblioteca On-line)`, url: artigo.url };
    const fontes = r.base.fontes.some((f) => f.url === fonte.url)
      ? r.base.fontes
      : [fonte, ...r.base.fontes];
    return {
      ...r,
      base: { ...r.base, fontes },
      comentarios: r.comentarios.map((c) =>
        c.conferencia.alertas.length === 0 && c.conferencia.estado !== 'com-fontes'
          ? {
              ...c,
              conferencia: {
                estado: 'so-material' as const,
                rotulo: 'Produzido com material informado por você. Consulte a fonte original.',
                alertas: [],
              },
            }
          : c,
      ),
    };
  };

  const pedidoDoGrupo = (artigo: ArtigoEstudo, grupo: GrupoEstudo): PedidoGerar => ({
    modo: 'comentario',
    tema: materialDoGrupo(artigo, grupo),
    contexto:
      `Estudo de A Sentinela da semana de ${semana.periodo}. Responda à pergunta do parágrafo ` +
      `com base somente nas anotações e referências fornecidas pelo usuário.`,
    anteriores: [],
  });

  // Gera os 3 comentários de um grupo do estudo. Com salvarProfundo, guarda
  // o profundo automaticamente (preparar todos os parágrafos de uma vez).
  const gerarTresDoEstudo = async (
    artigo: ArtigoEstudo,
    grupo: GrupoEstudo,
    mais = false,
    salvarProfundo = false,
  ): Promise<boolean> => {
    if (!temChave(chaves)) {
      setAviso('Falta sua chave gratuita para gerar. Cole em Ajustes — ela fica só neste celular.');
      irPara('ajustes');
      return false;
    }
    setEstudoGerandoGrupo(grupo.id);
    setGerando(true);
    setErro('');
    try {
      const anterioresTres = estudoTres[semana.chave+':'+grupo.id];
      const evitar = mais && anterioresTres ? anterioresTres.comentarios.map((c) => c.texto.slice(0, 220)) : [];
      const bruto = await gerarTresComentarios(
        { ...pedidoDoGrupo(artigo, grupo), anteriores: resumosAnteriores(salvos), estilo: [estilo.guiaPrompt,stylePrompt()].filter(Boolean).join('\n') },
        chaves,
        evitar,
      );
      const r = comFonteDoArtigo(bruto, artigo);
      setEstudoTres((atual) => ({
        ...atual,
        [semana.chave+':'+grupo.id]:
          mais && anterioresTres
            ? { ...r, comentarios: [...anterioresTres.comentarios, ...r.comentarios] }
            : r,
      }));
      if (salvarProfundo) {
        const profundo = r.comentarios.find((c) => c.rotulo === 'Profundo') ?? r.comentarios[0];
        if (profundo) {
          salvarTresGenerico(r, profundo, tituloDoGrupo(artigo, grupo), parteIdDoGrupo(semana.chave, grupo));
        }
      }
      if (r.comentarios.length < 3) {
        setAviso(`O modelo gratuito devolveu ${r.comentarios.length} de 3 comentários desta vez. Toque em "Gerar mais 3" para completar sem repetir.`);
      }
      return true;
    } catch (e) {
      if (e instanceof ErroGeracao && e.codigo === 'sem-chave') {
        setAviso(e.message);
        irPara('ajustes');
      } else {
        setErro(e instanceof Error ? e.message : 'Não consegui gerar agora. Tente de novo.');
      }
      return false;
    } finally {
      setEstudoGerandoGrupo(null);
      setGerando(false);
    }
  };

  // Um comentário profundo do grupo, na tela de resultado de sempre.
  const gerarUmDoEstudo = (artigo: ArtigoEstudo, grupo: GrupoEstudo) =>
    gerar(pedidoDoGrupo(artigo, grupo), tituloDoGrupo(artigo, grupo), parteIdDoGrupo(semana.chave, grupo), {
      titulo: `A Sentinela — “${artigo.titulo}” (Biblioteca On-line)`,
      url: artigo.url,
    });

  // Preparar a reunião inteira de uma vez (item 2): fila parte por parte,
  // com progresso, pausa e retomada; não regenera o que já está pronto.
  const partesComentaveis = useMemo(
    () => [...semana.meioSemana, ...semana.fimSemana].filter((p) => p.comentavel),
    [semana],
  );

  const prepararReuniaoInteira = async (refazer = false) => {
    if(!semana.confirmada){setAviso('Confirme a programação antes de preparar a reunião.');irPara('semana');return;}
    if (!temChave(chaves)) {
      setAviso('Falta sua chave gratuita para gerar. Cole em Ajustes — ela fica só neste celular.');
      irPara('ajustes');
      return;
    }
    pararPreparacao.current = false;
    setPreparando(true);
    setErro('');
    const anteriores = new Map(
      (preparacao && preparacao.semanaChave === semana.chave ? preparacao.itens : []).map((i) => [i.parteId, i]),
    );
    let itens: ItemPreparacao[] = partesComentaveis.map((p) => {
      const antigo = anteriores.get(p.id);
      if (!refazer && antigo?.estado === 'pronto') return antigo;
      if (!refazer && preparados.has(p.id)) {
        const salvo = salvos.find((s) => s.parteId === p.id && s.semanaChave===semana.chave);
        if (salvo) return { parteId: p.id, titulo: p.titulo, estado: 'pronto', resultado: salvo.resultado };
      }
      return { parteId: p.id, titulo: p.titulo, estado: 'pendente' };
    });
    const gravar = () => {
      const nova: Preparacao = { semanaChave: semana.chave, itens: [...itens], atualizadoEm: new Date().toISOString() };
      setPreparacao(nova);
      try{gravarPreparacao(nova)}catch(e){setErro("O progresso não pôde ser salvo. Libere espaço antes de continuar.");pararPreparacao.current=true}
    };
    gravar();
    for (let idx = 0; idx < itens.length; idx += 1) {
      if (pararPreparacao.current) break;
      if (itens[idx].estado === 'pronto') continue;
      const parte = partesComentaveis[idx];
      itens = itens.map((i, j) => (j === idx ? { ...i, estado: 'gerando', erro: undefined } : i));
      gravar();
      try {
        let resultado: Resultado;
        if(!parte.contexto.trim())throw new Error("Adicione uma anotação ou trecho selecionado desta parte na programação antes de gerar.");
        if (parte.modo === 'joias') {
          const r = await gerarJoias(
            {
              quantidade: 3,
              leitura: semana.leitura,
              extra: parte.contexto,
              contexto: `Semana de ${semana.periodo}.`,
              anteriores: resumosAnteriores(salvos),
              evitar: [],
            },
            chaves,
          );
          resultado = {
            versoes: {
              profunda: r.joias.map((j) => `${j.versiculo} — ${j.titulo}\n${j.comentario}`).join('\n\n'),
              curta: r.joias[0]?.comentario ?? '',
              natural: r.joias[0]?.comentario ?? '',
            },
            base: {
              fontes: r.joias.map((j) => j.fonte).filter(Boolean) as { titulo: string; url: string }[],
              textos: r.joias.map((j) => j.versiculo),
              pontos: r.joias.map((j) => j.titulo),
            },
            detalhes: [],
            avisoFontes: r.avisoFontes,
            modelo: r.modelo,
          };
        } else {
          resultado = await gerarComentario(
            {
              modo: 'comentario',
              tema: parte.titulo,
              contexto: parte.contexto,
              link: parte.fonteUrl,
              anteriores: resumosAnteriores(salvos),
              estilo: [estilo.guiaPrompt,stylePrompt()].filter(Boolean).join('\n'),
            },
            chaves,
          );
        }
        itens = itens.map((i, j) => (j === idx ? { ...i, estado: 'pronto', resultado } : i));
      } catch (e) {
        itens = itens.map((i, j) =>
          j === idx
            ? { ...i, estado: 'erro', erro: e instanceof Error ? e.message : 'Não consegui gerar esta parte.' }
            : i,
        );
        if (e instanceof ErroGeracao && e.codigo === 'sem-internet') {
          gravar();
          break;
        }
      }
      gravar();
    }
    setPreparando(false);
    const prontas = itens.filter((i) => i.estado === 'pronto').length;
    setAviso(
      pararPreparacao.current
        ? `Preparação pausada: ${prontas} de ${itens.length} partes prontas. Toque em continuar quando quiser.`
        : `Reunião preparada: ${prontas} de ${itens.length} partes prontas para revisar.`,
    );
  };

  const salvarPreparacaoToda = () => {
    if (!preparacao) return;
    const novos: Salvo[] = preparacao.itens
      .filter((i) => i.estado === 'pronto' && i.resultado && !salvos.some((s) => s.semanaChave===semana.chave && s.parteId === i.parteId && s.titulo === i.titulo))
      .map((i) => ({
        id: `${Date.now()}-${i.parteId}`,
        criadoEm: new Date().toISOString(),
      semanaChave: semana.chave,
        titulo: i.titulo,
        parteId: i.parteId,
        modo: i.parteId === 'joias' ? ('joias' as Modo) : ('comentario' as Modo),
        resultado: i.resultado as Resultado,
        jaComentei: false,
      }));
    if (novos.length > 0) setSalvos((s) => [...novos, ...s]);
    setAviso(novos.length > 0 ? `${novos.length} comentários salvos neste aparelho.` : 'Tudo já estava salvo.');
  };

  const tituloDaJoia = (j: Joia) => `Joia — ${j.versiculo}: ${j.titulo}`;
  const salvoDaJoia = (j: Joia) =>
    salvos.find((s) => s.titulo === tituloDaJoia(j) && s.resultado.versoes.profunda === j.comentario);

  const salvarJoia = (j: Joia, jaComentei = false) => {
    if (salvoDaJoia(j)) return;
    const novo: Salvo = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      criadoEm: new Date().toISOString(),
      semanaChave: semana.chave,
      titulo: tituloDaJoia(j),
      parteId: 'joias',
      modo: 'joias',
      resultado: {
        versoes: { profunda: j.comentario, curta: j.comentario, natural: j.comentario },
        base: {
          fontes: j.fonte ? [j.fonte] : [],
          textos: [j.versiculo],
          pontos: [j.titulo],
        },
        detalhes: [],
        avisoFontes: joiasAviso,
        modelo: '',
      },
      jaComentei,
    };
    setSalvos((s) => [novo, ...s]);
  };

  const alternarJaComentei = (id: string) =>
    setSalvos((s) => s.map((x) => (x.id === id ? { ...x, jaComentei: !x.jaComentei } : x)));


  const abrirSalvo = (salvo: Salvo) => {
    setResultado(salvo.resultado);
    setSalvoAtualId(salvo.id);
    setRascunho({ modo: salvo.modo, tema: '', link: '', contexto: '', titulo: salvo.titulo, parteId: salvo.parteId });
    irPara('resultado');
  };

  const parecido = useMemo(
    () => (resultado ? maisParecido(resultado.versoes.profunda, salvos.filter((s) => s.id !== salvoAtualId)) : null),
    [resultado, salvos, salvoAtualId],
  );

  return (
    <div className="premium-shell">
      <AppHeader subtitle="Preparação e estudo pessoal" onSettings={()=>irPara('perfil')}/>
      <main className="pb-seguro px-4 pt-4">
        {historico.length > 0 && tela !== 'inicio' && (
          <button
            onClick={voltar}
            className="mb-3 flex items-center gap-1 text-sm font-semibold text-roxo"
          >
            <ChevronLeft size={18} /> Voltar
          </button>
        )}

        {erro && (
          <div className="mb-4 flex gap-2 rounded-card border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <TriangleAlert size={18} className="mt-0.5 shrink-0" />
            <p>{erro}</p>
          </div>
        )}
        {aviso && (
          <div className="mb-4 flex gap-2 rounded-card border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            <Check size={18} className="mt-0.5 shrink-0" />
            <p>{aviso}</p>
          </div>
        )}

        {tela==='inicio'&&<HomePanel weekLabel={semana.periodo} meetingLabel={semana.datas||'Reuniões da semana'} confirmed={!!semana.confirmada} progress={partesComentaveis.length?100*partesComentaveis.filter(p=>preparados.has(p.id)||preparacao?.semanaChave===semana.chave&&preparacao.itens.some(i=>i.parteId===p.id&&i.estado==='pronto')).length/partesComentaveis.length:0} onReadOfficial={abrirProgramacao} onPrepare={()=>{setEditaSemana(!semana.confirmada);irPara('semana')}} onResume={()=>irPara('salvos')} shortcuts={[
          {id:'joias',title:'Joias espirituais',icon:Gem,onClick:()=>irPara('joias')},
          {id:'estudo',title:'Estudo de A Sentinela',icon:BookOpen,onClick:abrirEstudoLeitor},
          {id:'gerar',title:'Criar comentário',icon:MessageSquareText,onClick:()=>{setRascunho(RASCUNHO_VAZIO);irPara('gerar')}},
          {id:'assistente',title:'Assistente de estudo',icon:Sparkles,onClick:()=>irPara('assistente')}
        ]} recent={salvos.slice(0,4).map(s=>({id:s.id,title:s.titulo,description:s.categoria||'Comentário salvo',icon:Bookmark,onClick:()=>abrirSalvo(s)}))}/>}
        {tela==='pesquisar'&&<Hub title="Pesquisar" description="Ferramentas de estudo e consulta de referências." items={[
          {id:'gerar',title:'Criar comentário',description:'Uma resposta natural ou três opções',icon:MessageSquareText,onClick:()=>{setRascunho(RASCUNHO_VAZIO);irPara('gerar')}},
          {id:'estilo',title:'Pesquisa em três níveis',description:'Resposta, aprofundamento e aplicação',icon:BookOpenCheck,onClick:()=>irPara('estilo')},
          {id:'joias',title:'Joias espirituais da semana',icon:Gem,onClick:()=>irPara('joias')},
          {id:'explorador',title:'Explorador de Joias Espirituais',icon:Compass,onClick:()=>irPara('explorador')},
          {id:'conexoes',title:'Conexões Bíblicas',icon:Network,onClick:()=>irPara('conexoes')},
          {id:'assistente',title:'Assistente de Estudo',icon:Sparkles,onClick:()=>irPara('assistente')},
          {id:'foto',title:'Analisar Imagem',icon:Camera,onClick:()=>irPara('foto')},
          {id:'jw',title:'Abrir JW Library',description:'Abrir o app oficial por compartilhamento',icon:ExternalLink,onClick:()=>void abrirJwLibrary().catch(e=>setAviso(String(e)))}
        ]}/>}
        {tela==='perfil'&&<><Hub title="Perfil" description="Personalização, integração e configurações." items={[
          {id:'estilo',title:'Meu Estilo de Comentário',icon:UserRound,onClick:()=>irPara('estilo')},
          {id:'ajustes',title:'Configurações de IA e privacidade',description:'Provedores, chaves, backup, lembretes e atualizações',icon:Settings,onClick:()=>irPara('ajustes')},
          {id:'jw',title:'Integração com JW Library',description:'Abra o app oficial e use Compartilhar → Comenta Aí',icon:LibraryBig,onClick:()=>void abrirJwLibrary().catch(e=>setAviso(String(e)))}
        ]}/><div className="mt-4"><ThemeSelector/></div></>}
        {tela === 'semana' && (<>
          <h1 className="text-2xl font-semibold mb-4">Preparação da Reunião</h1>
          <button className="mb-3 rounded-xl bg-roxo-soft text-roxo p-3 w-full" onClick={abrirProgramacao}>Ler e preparar a programação oficial</button>
          <button className="mb-3 rounded-xl bg-roxo-soft text-roxo p-3 w-full" onClick={()=>irPara('estudo')}>Organização manual dos parágrafos de A Sentinela</button>
          <button className="mb-3 rounded-xl bg-roxo-soft text-roxo p-3 w-full" onClick={()=>setEditaSemana(v=>!v)}>{editaSemana?'Fechar cadastro':'Cadastrar/editar programação'}</button>
          {editaSemana&&<MeetingEditor key={semana.chave} semana={semana} onSave={s=>{setSemana(s);setAviso('Programação salva');}}/>}
          <TelaSemana
            semana={semana}
            deslocamento={deslocamento}
            carregandoSemana={carregandoSemana}
            avisoSemana={avisoSemana}
            aoTrocarSemana={setDeslocamento}
            aoAtualizarSemana={() => void carregarSemana(deslocamento)}
            preparados={preparados}
            aoAbrirParte={abrirGeradorDaParte}
            aoAbrirEstudo={abrirEstudoLeitor}
            aoModoReuniao={() => irPara('reuniao')}
            aoPrepararTudo={() => irPara('preparar')}
            totalSalvos={salvos.filter(s=>s.semanaChave===semana.chave).length}
          /></>
        )}

        {tela === 'gerar' && (<>
          <button className="w-full mb-3 rounded-xl bg-roxo-soft text-roxo p-3" onClick={()=>irPara('estilo')}>Pesquisa em três níveis · Meu Estilo</button>
          <TelaGerar
            rascunho={rascunho}
            gerando={gerando}
            aoGerar={(tema, link, outroAngulo, ideiaFalada) =>
              gerar(
                { modo: 'comentario', tema, link: link || undefined, contexto: rascunho.contexto, outroAngulo, ideiaFalada, anteriores: [] },
                rascunho.titulo || 'Comentário',
                rascunho.parteId,
              )
            }
            aoGerarTres={(tema, link, ideiaFalada) =>
              void gerarTres(
                { modo: 'comentario', tema, link: link || undefined, contexto: rascunho.contexto, ideiaFalada, anteriores: [] },
                rascunho.titulo || 'Comentário',
                rascunho.parteId,
              )
            }
            aoAvisar={setAviso}
          /></>
        )}

        {tela==='conexoes'&&<Connections chaves={chaves} onSave={salvarPesquisa}/>}
        {tela==='voz'&&<VoiceTraining chaves={chaves} salvos={salvos} onSave={salvarPesquisa}/>}
        {tela==='discursos'&&<SpeechLab chaves={chaves} onSave={salvarPesquisa}/>}
        {tela==='assistente'&&<AssistantScreen chaves={chaves} onSave={salvarPesquisa}/>}
        {tela==='explorador'&&<GemsScreen chaves={chaves} onSave={salvarPesquisa}/>}
        {tela === 'joias' && (<>
          <button className="w-full mb-3 rounded-xl bg-roxo-soft p-3 text-roxo" onClick={()=>irPara('explorador')}>Explorador de Joias Espirituais</button>
          <button className="w-full mb-3 rounded-xl bg-roxo-soft p-3 text-roxo" onClick={()=>irPara('assistente')}>Assistente de Estudo</button>
          <button className="w-full mb-3 rounded-xl bg-roxo-soft p-3 text-roxo" onClick={()=>irPara('conexoes')}>Conexões Bíblicas</button>
          <TelaJoias
            semana={semana}
            gerando={gerando}
            joias={joiasGeradas}
            avisoFontes={joiasAviso}
            pedidas={joiasPedidas}
            salvoDaJoia={salvoDaJoia}
            aoGerar={(tema) =>
              gerar(
                { modo: 'joias', tema, contexto: `Joias espirituais da leitura da semana: ${semana.leitura} (${semana.periodo}).`, anteriores: [] },
                'Joias espirituais',
                'joias',
              )
            }
            aoGerarLista={(quantidade, extra, acrescentar) =>
              void gerarListaJoias(quantidade, extra, acrescentar)
            }
            aoSalvarJoia={(j) => {
              salvarJoia(j);
              setAviso('Joia salva neste aparelho.');
            }}
            aoSalvarTodas={() => {
              joiasGeradas.forEach((j) => salvarJoia(j));
              setAviso('Joias salvas neste aparelho.');
            }}
            aoAlternarJoia={(j) => {
              const salvo = salvoDaJoia(j);
              if (salvo) alternarJaComentei(salvo.id);
              else salvarJoia(j, true);
            }}
            aoAvisar={setAviso}
          /></>
        )}

        {tela === 'foto' && <ImageAnalysis chaves={chaves} onSave={salvarPesquisa}/>}
        {tela === 'resultado' && resultado && (
          <TelaResultado
            resultado={resultado}
            titulo={rascunho.titulo || 'Comentário'}
            parecido={parecido ? parecido.salvo.titulo : null}
            jaSalvo={salvoAtualId !== null}
            gerando={gerando}
            aoSalvar={salvarResultado}
            aoOutroAngulo={() =>
              gerar(
                {
                  modo: rascunho.modo,
                  tema: rascunho.tema || rascunho.titulo,
                  link: rascunho.link || undefined,
                  contexto: rascunho.contexto,
                  outroAngulo: true,
                  anteriores: [],
                },
                rascunho.titulo || 'Comentário',
                rascunho.parteId,
              )
            }
            aoAvisar={setAviso}
          />
        )}

        {tela === 'tres' && tres && (
          <TelaTres
            tres={tres}
            titulo={tresTitulo}
            gerando={gerando}
            aoSalvar={salvarComentarioTres}
            aoGerarMais={() => tresPedido && void gerarTres(tresPedido, tresTitulo, tresParteId, true)}
            aoAvisar={setAviso}
          />
        )}

        {tela === 'preparar' && (
          <TelaPreparar
            semana={semana}
            preparacao={preparacao && preparacao.semanaChave === semana.chave ? preparacao : null}
            preparando={preparando}
            totalPartes={partesComentaveis.length}
            aoPreparar={() => void prepararReuniaoInteira(false)}
            aoRefazer={() => void prepararReuniaoInteira(true)}
            aoPausar={() => {
              pararPreparacao.current = true;
            }}
            aoSalvarTudo={salvarPreparacaoToda}
            aoRevisar={(item) => {
              if (!item.resultado) return;
              setResultado(item.resultado);
              setSalvoAtualId(null);
              setRascunho({ modo: 'comentario', tema: item.titulo, link: '', contexto: '', titulo: item.titulo, parteId: item.parteId });
              irPara('resultado');
            }}
          />
        )}

        {tela === 'estudo' && (<>
          <button className="w-full mb-3 rounded-xl bg-roxo-soft text-roxo p-3" onClick={abrirEstudoLeitor}>Ler A Sentinela na fonte oficial dentro do app</button>
          <TelaEstudo
            semana={semana}
            salvos={salvos}
            gerando={gerando}
            tresPorGrupo={estudoTres}
            gerandoGrupo={estudoGerandoGrupo}
            aoGerarTres={(artigo, grupo, mais) => gerarTresDoEstudo(artigo, grupo, mais)}
            aoPrepararGrupo={(artigo, grupo) => gerarTresDoEstudo(artigo, grupo, false, true)}
            aoGerarUm={(artigo, grupo) => void gerarUmDoEstudo(artigo, grupo)}
            aoSalvarTres={(artigo, grupo, tres, c, jaComentei) => {
              salvarTresGenerico(tres, c, tituloDoGrupo(artigo, grupo), parteIdDoGrupo(semana.chave, grupo), jaComentei);
              setAviso(jaComentei ? 'Marcado como já comentei e salvo.' : 'Comentário salvo neste aparelho.');
            }}
            aoAlternar={alternarJaComentei}
            aoAvisar={setAviso}
          /></>
        )}

        {tela === 'salvos' && <button className="w-full mb-3 rounded-xl bg-roxo-soft p-3 text-roxo" onClick={()=>irPara('discursos')}>Laboratório de Discursos</button>}
        {tela === 'salvos' && <LibraryScreen salvos={salvos} onChange={setSalvos} onOpen={abrirSalvo} onMeeting={()=>irPara('reuniao')} onVoice={()=>irPara('voz')}/>}
        {tela === 'reuniao' && (
          <MeetingMode salvos={salvos} semana={semana} onChange={setSalvos} />
        )}

        {tela==='estilo'&&<StyleScreen chaves={chaves} onSave={salvarPesquisa}/>}
        {tela === 'ajustes' && (<>
          <button className="w-full mb-3 rounded-xl bg-roxo-soft p-3 text-roxo" onClick={()=>void abrirJwLibrary().catch(e=>setAviso(String(e)))}>Abrir JW Library</button><button className="w-full mb-3 rounded-xl bg-roxo-soft p-3 text-roxo" onClick={()=>irPara('estilo')}>Meu Estilo de Comentário</button>
          <TelaAjustes
            chaves={chaves}
            salvos={salvos}
            semana={semana}
            estilo={estilo}
            aoImportar={(novosSalvos, novasChaves) => {
              setSalvos(novosSalvos);
              if (novasChaves) {
                void salvarChavesSeguras(novasChaves).then(()=>setChaves(novasChaves),()=>setAviso('Falha ao restaurar a chave protegida.'));
              }
            }}
            aoSalvar={(novas) => {
              void salvarChavesSeguras(novas).then(()=>{setChaves(novas);setAviso('Chave protegida neste aparelho.')},()=>setAviso('Não consegui guardar a chave com segurança.'));
            }}
            aoAvisar={setAviso}
          /></>
        )}
      </main>

      {tela==='leitor'&&readerSession&&<ReadingPreparation key={readerSession.id} session={readerSession} chaves={chaves} parts={readerSession.week===semana.chave?[...semana.meioSemana,...semana.fimSemana]:[]} onClose={voltar} onSave={salvarDoLeitor} shared={readerShared} onSettings={()=>irPara('ajustes')}/>}
      {tela!=='leitor'&&<UpdatePrompt />}

      <BottomNavigation active={tela==='inicio'?'inicio':(['semana','preparar','estudo','reuniao'].includes(tela)?'preparar':(['salvos','discursos','voz'].includes(tela)?'biblioteca':(['perfil','ajustes','estilo'].includes(tela)?'perfil':'pesquisar')))} onNavigate={(area:PremiumArea)=>{if(gerando||preparando){setAviso('Aguarde a geração atual ou pause a preparação.');return;}setHistorico([]);setTela(area==='preparar'?'semana':area==='biblioteca'?'salvos':area);window.scrollTo(0,0)}}/>

    </div>
  );
}

export function BotaoNav({ rotulo, icone, ativo, aoTocar }: { rotulo: string; icone: React.ReactNode; ativo: boolean; aoTocar: () => void }) {
  return (
    <button
      onClick={aoTocar}
      className={`flex flex-col items-center gap-0.5 py-2.5 text-xs font-semibold ${ativo ? 'text-roxo' : 'text-suave'}`}
    >
      {icone}
      {rotulo}
    </button>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-roxo">{titulo}</h3>
      <div className="overflow-hidden rounded-card bg-white shadow-card">{children}</div>
    </section>
  );
}

function TelaSemana({
  semana,
  deslocamento,
  carregandoSemana,
  avisoSemana,
  aoTrocarSemana,
  aoAtualizarSemana,
  preparados,
  aoAbrirParte,
  aoAbrirEstudo,
  aoModoReuniao,
  aoPrepararTudo,
  totalSalvos,
}: {
  semana: SemanaDados;
  deslocamento: number;
  carregandoSemana: boolean;
  avisoSemana: string;
  aoTrocarSemana: (d: number) => void;
  aoAtualizarSemana: () => void;
  preparados: Set<string>;
  aoAbrirParte: (p: Parte) => void;
  aoAbrirEstudo: () => void;
  aoModoReuniao: () => void;
  aoPrepararTudo: () => void;
  totalSalvos: number;
}) {
  const grupos = (partes: Parte[]) => {
    const mapa = new Map<string, Parte[]>();
    for (const p of partes) {
      const lista = mapa.get(p.secao) ?? [];
      lista.push(p);
      mapa.set(p.secao, lista);
    }
    return [...mapa.entries()];
  };

  const linha = (parte: Parte) => {
    const pronto = preparados.has(parte.id);
    const conteudo = (
      <>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-roxo-soft text-sm font-extrabold text-roxo">
          {parte.numero ?? '♪'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold leading-snug text-tinta">{parte.titulo}</span>
          {parte.tempo && <span className="block text-xs text-suave">{parte.tempo}</span>}
          {parte.id === 'estudo-sentinela' && (
            <span className="block text-xs font-semibold text-roxo">
              Toque para ler e preparar parágrafo por parágrafo
            </span>
          )}
        </span>
        {parte.comentavel &&
          (pronto ? (
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-xs font-bold text-ok">
              <Check size={14} /> Preparado
            </span>
          ) : (
            <span className="shrink-0 rounded-full bg-dourado-soft px-2 py-1 text-xs font-bold text-[#8A6414]">
              Falta preparar
            </span>
          ))}
      </>
    );
    return parte.comentavel ? (
      <button
        key={parte.id}
        onClick={() => (parte.id === 'estudo-sentinela' ? aoAbrirEstudo() : aoAbrirParte(parte))}
        className="flex w-full items-center gap-3 border-b border-linha px-4 py-3 text-left last:border-b-0"
      >
        {conteudo}
      </button>
    ) : (
      <div key={parte.id} className="flex items-center gap-3 border-b border-linha px-4 py-3 last:border-b-0">
        {conteudo}
      </div>
    );
  };

  return (
    <div>
      <div className="mb-4 rounded-card bg-white p-4 text-tinta shadow-card border border-linha">
        <p className="text-xs font-bold uppercase tracking-wider text-roxo">Preparação da semana</p>
        <h2 className="mt-1 text-lg font-extrabold">{semana.periodo}</h2>
        <p className="text-sm text-suave">Leitura da Bíblia: {semana.leitura}</p>
        <p className="mt-1 text-xs text-suave">
          {carregandoSemana
            ? 'Carregando programação local…'
            : semana.origem === 'oficial'
              ? 'Programação conferida na Biblioteca On-line em 27/12/2026. Leia a programação atual ao vivo.'
              : semana.origem === 'cache'
                ? 'Semana guardada neste aparelho da última busca oficial.'
                : semana.confirmada ? 'Programação confirmada por você.' : 'Programação oficial ao vivo disponível; a lista pessoal ainda não foi confirmada.'}
        </p>
        {avisoSemana && <p className="mt-1 text-xs font-semibold text-roxo">{avisoSemana}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            onClick={aoPrepararTudo}
            className="flex items-center gap-2 rounded-full bg-roxo px-4 py-3 text-sm font-medium text-white"
          >
            <ListChecks size={16} /> Preparar a reunião inteira
          </button>
          <button
            onClick={aoModoReuniao}
            className="flex items-center gap-2 rounded-full bg-roxo-soft px-4 py-2 text-sm font-extrabold text-roxo"
          >
            <BookOpen size={16} /> Modo reunião ({totalSalvos} salvos)
          </button>
          <button
            onClick={aoAbrirEstudo}
            className="flex items-center gap-2 rounded-full bg-roxo-soft px-4 py-2 text-sm font-extrabold text-roxo"
          >
            <BookOpen size={16} /> Estudo de A Sentinela
          </button>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-card bg-fundo p-1">
          <button onClick={() => aoTrocarSemana(0)} className={`rounded-lg py-1.5 text-xs font-extrabold ${deslocamento === 0 ? 'bg-white text-roxo' : 'text-roxo'}`}>
            Esta semana
          </button>
          <button onClick={() => aoTrocarSemana(1)} className={`rounded-lg py-1.5 text-xs font-extrabold ${deslocamento === 1 ? 'bg-white text-roxo' : 'text-roxo'}`}>
            Próxima semana
          </button>
          <button onClick={aoAtualizarSemana} className="flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-extrabold text-roxo">
            <RefreshCw size={13} className={carregandoSemana ? 'girando' : ''} /> Atualizar
          </button>
        </div>
      </div>

      <h2 className="mb-2 text-base font-extrabold text-tinta">Reunião do meio de semana</h2>
      <p className="-mt-1 mb-3 text-sm text-suave">Nossa Vida e Ministério Cristão — toque numa parte para preparar o comentário.</p>
      {grupos(semana.meioSemana).map(([secao, partes]) => (
        <Secao key={secao} titulo={secao}>
          {partes.map(linha)}
        </Secao>
      ))}

      <h2 className="mb-2 text-base font-extrabold text-tinta">Reunião do fim de semana</h2>
      {grupos(semana.fimSemana).map(([secao, partes]) => (
        <Secao key={secao} titulo={secao}>
          {partes.map(linha)}
        </Secao>
      ))}
    </div>
  );
}

function BotaoGerar({ gerando, rotulo, aoTocar, desabilitado }: { gerando: boolean; rotulo: string; aoTocar: () => void; desabilitado?: boolean }) {
  return (
    <button
      onClick={aoTocar}
      disabled={gerando || desabilitado}
      className="flex w-full items-center justify-center gap-2 rounded-card bg-roxo px-4 py-3.5 text-base font-extrabold text-white shadow-card disabled:opacity-50"
    >
      {gerando ? <Loader2 size={20} className="girando" /> : <Sparkles size={20} />}
      {gerando ? 'Pesquisando e gerando…' : rotulo}
    </button>
  );
}

function TelaGerar({
  rascunho,
  gerando,
  aoGerar,
  aoGerarTres,
  aoAvisar,
}: {
  rascunho: Rascunho;
  gerando: boolean;
  aoGerar: (tema: string, link: string, outroAngulo: boolean, ideiaFalada?: string) => void;
  aoGerarTres: (tema: string, link: string, ideiaFalada?: string) => void;
  aoAvisar: (msg: string) => void;
}) {
  const [tema, setTema] = useState(rascunho.tema);
  const [link, setLink] = useState(rascunho.link);
  const [ideiaFalada, setIdeiaFalada] = useState('');
  const [ouvindo, setOuvindo] = useState(false);
  const ditar = async () => {
    setOuvindo(true);
    try {
      const texto = await reconhecerFala('pt-BR',true);
      setIdeiaFalada((atual) => (atual ? `${atual} ${texto}` : texto));
      aoAvisar('Ideia ouvida. Ela entra no comentário do seu jeito.');
    } catch (e) {
      aoAvisar(e instanceof Error ? e.message : 'Não consegui ouvir agora.');
    } finally {
      setOuvindo(false);
    }
  };
  const linkOk = link.trim() === '' || linkOficialValido(link);

  return (
    <div>
      <h2 className="mb-1 text-lg font-extrabold text-tinta">{rascunho.titulo || 'Gerar comentário'}</h2>
      {rascunho.contexto && <p className="mb-3 text-sm text-suave">{rascunho.contexto}</p>}
      <label className="mb-1 block text-sm font-bold text-tinta">Assunto, parágrafo ou pergunta</label>
      <textarea
        value={tema}
        onChange={(e) => setTema(e.target.value)}
        rows={4}
        maxLength={6000}
        placeholder="Cole aqui o parágrafo, a pergunta ou escreva o assunto do estudo…"
        className="mb-4 w-full rounded-card border border-linha bg-white p-3 text-[15px] shadow-card focus:border-roxo"
      />
      <label className="mb-1 flex items-center gap-1 text-sm font-bold text-tinta">
        <Link2 size={16} /> Link oficial (opcional)
      </label>
      <input
        value={link}
        onChange={(e) => setLink(e.target.value)}
        inputMode="url"
        placeholder="https://www.jw.org/… ou https://wol.jw.org/…"
        className={`mb-1 w-full rounded-card border bg-white p-3 text-[15px] shadow-card ${linkOk ? 'border-linha focus:border-roxo' : 'border-red-300'}`}
      />
      {link.trim() !== '' &&
        (linkOk ? (
          <p className="mb-3 flex items-center gap-1 text-xs font-semibold text-ok">
            <Check size={14} /> Link oficial aceito. Abra a página para conferir; o app não extrai conteúdo automaticamente.
          </p>
        ) : (
          <p className="mb-3 flex items-center gap-1 text-xs font-semibold text-red-700">
            <TriangleAlert size={14} /> Só aceito links do jw.org ou da Biblioteca On-line (wol.jw.org).
          </p>
        ))}
      <div className="mb-4 rounded-card bg-white p-3 shadow-card">
        <button
          onClick={() => void ditar()}
          disabled={ouvindo}
          className="flex w-full items-center justify-center gap-2 rounded-card bg-roxo-soft px-4 py-3 font-extrabold text-roxo disabled:opacity-50"
        >
          {ouvindo ? <Loader2 size={18} className="girando" /> : <Mic size={18} />}
          {ouvindo ? 'Ouvindo… fale sua ideia' : 'Ditar minha ideia falando'}
        </button>
        {ideiaFalada && (
          <p className="mt-2 text-sm leading-relaxed text-tinta">
            <strong>Sua ideia:</strong> {ideiaFalada}
          </p>
        )}
        <p className="mt-1 text-xs text-suave">O microfone só é pedido ao tocar. O reconhecimento pode usar o serviço de voz configurado no aparelho.</p>
      </div>
      <BotaoGerar
        gerando={gerando}
        rotulo="Gerar comentário"
        desabilitado={!linkOk || (tema.trim() === '' && link.trim() === '' && ideiaFalada.trim() === '')}
        aoTocar={() => aoGerar(tema.trim(), link.trim(), false, ideiaFalada.trim() || undefined)}
      />
      <button
        onClick={() => aoGerarTres(tema.trim(), link.trim(), ideiaFalada.trim() || undefined)}
        disabled={gerando || !linkOk || (tema.trim() === '' && link.trim() === '' && ideiaFalada.trim() === '')}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-card border border-roxo bg-white px-4 py-3.5 font-extrabold text-roxo shadow-card disabled:opacity-50"
      >
        <Sparkles size={18} /> Gerar 3 comentários diferentes (curto, natural, profundo)
      </button>
      <p className="mt-3 text-xs leading-relaxed text-suave">
        O comentário é gerado a partir do material informado; links oficiais não são lidos automaticamente. A IA não representa publicação oficial. Confira as fontes
        na base da pesquisa antes de comentar. A geração usa modelos gratuitos e pode levar
        de alguns segundos a cerca de 2 minutos. A geração usa sua chave gratuita, guardada só neste celular (Ajustes).
      </p>
    </div>
  );
}

function TelaJoias({
  semana,
  gerando,
  joias,
  avisoFontes,
  pedidas,
  salvoDaJoia,
  aoGerar,
  aoGerarLista,
  aoSalvarJoia,
  aoSalvarTodas,
  aoAlternarJoia,
  aoAvisar,
}: {
  semana: SemanaDados;
  gerando: boolean;
  joias: Joia[];
  avisoFontes: string;
  pedidas: number;
  salvoDaJoia: (j: Joia) => Salvo | undefined;
  aoGerar: (tema: string) => void;
  aoGerarLista: (quantidade: number, extra: string, acrescentar: boolean) => void;
  aoSalvarJoia: (j: Joia) => void;
  aoSalvarTodas: () => void;
  aoAlternarJoia: (j: Joia) => void;
  aoAvisar: (msg: string) => void;
}) {
  const perguntas = semana.joiasPerguntas.length > 0 ? semana.joiasPerguntas : ['Que joias espirituais você encontrou na leitura da Bíblia desta semana?'];
  const [pergunta, setPergunta] = useState(perguntas[perguntas.length - 1]);
  const [extra, setExtra] = useState('');
  const [quantidade, setQuantidade] = useState(6);
  const perguntaAberta = pergunta === perguntas[perguntas.length - 1];
  const faltam = pedidas > joias.length;

  return (
    <div>
      <h2 className="mb-1 flex items-center gap-2 text-lg font-extrabold text-tinta">
        <Gem size={20} className="text-roxo" /> Joias espirituais
      </h2>
      <p className="mb-4 text-sm text-suave">
        Leitura da semana: {semana.leitura} ({semana.periodo}). Na pergunta aberta, o app gera
        várias joias de uma vez, cada uma de um versículo diferente, prontas para falar em até
        uns 30 segundos, com base da pesquisa em fontes oficiais.
      </p>
      <div className="mb-4 space-y-2">
        {perguntas.map((p) => (
          <button
            key={p}
            onClick={() => setPergunta(p)}
            className={`w-full rounded-card border p-3 text-left text-[15px] font-semibold shadow-card ${
              pergunta === p ? 'border-roxo bg-roxo-soft text-roxo-deep' : 'border-linha bg-white text-tinta'
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      {perguntaAberta && (
        <div className="mb-4">
          <label className="mb-2 block text-sm font-bold text-tinta">Quantas joias de uma vez?</label>
          <div className="grid grid-cols-3 gap-1 rounded-card bg-roxo-light p-1">
            {[3, 6, 10].map((q) => (
              <button
                key={q}
                onClick={() => setQuantidade(q)}
                className={`rounded-lg py-2 text-sm font-extrabold ${quantidade === q ? 'bg-white text-roxo shadow-card' : 'text-roxo-deep/70'}`}
              >
                {q} joias
              </button>
            ))}
          </div>
        </div>
      )}

      <label className="mb-1 block text-sm font-bold text-tinta">Quer acrescentar algo? (opcional)</label>
      <textarea
        value={extra}
        onChange={(e) => setExtra(e.target.value)}
        rows={3}
        maxLength={2000}
        placeholder="Um versículo que chamou sua atenção, uma ideia sua…"
        className="mb-4 w-full rounded-card border border-linha bg-white p-3 text-[15px] shadow-card focus:border-roxo"
      />

      {perguntaAberta ? (
        <BotaoGerar
          gerando={gerando}
          rotulo={`Gerar ${quantidade} joias de uma vez`}
          aoTocar={() => aoGerarLista(quantidade, extra.trim(), false)}
        />
      ) : (
        <BotaoGerar
          gerando={gerando}
          rotulo="Gerar joia espiritual"
          aoTocar={() => aoGerar(extra.trim() ? `${pergunta}

${extra.trim()}` : pergunta)}
        />
      )}

      {perguntaAberta && joias.length > 0 && (
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-tinta">
              {joias.length} {joias.length === 1 ? 'joia gerada' : 'joias geradas'}
            </h3>
            <button
              onClick={aoSalvarTodas}
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-dourado px-3 py-1.5 text-sm font-extrabold text-roxo-deep"
            >
              <Bookmark size={15} /> Salvar todas
            </button>
          </div>
          {faltam && (
            <p className="mb-3 flex gap-2 rounded-card border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <TriangleAlert size={18} className="mt-0.5 shrink-0" />
              O modelo gratuito devolveu menos joias que o pedido desta vez. Toque em "Gerar mais
              joias" para completar com outras, sem repetir as de cima.
            </p>
          )}
          {avisoFontes && <p className="mb-3 text-xs leading-relaxed text-suave">{avisoFontes}</p>}

          <div className="space-y-3">
            {joias.map((j, i) => {
              const salvo = salvoDaJoia(j);
              return (
                <article key={`${j.versiculo}-${i}`} className="rounded-card bg-white p-4 shadow-card">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-roxo">
                    {j.versiculo}
                  </p>
                  <h4 className="mb-2 mt-0.5 text-[16px] font-extrabold leading-snug text-tinta">
                    {j.titulo}
                  </h4>
                  <p className="whitespace-pre-line text-[15px] leading-relaxed text-tinta">
                    {j.comentario}
                  </p>
                  <p className="mt-2 text-xs font-semibold text-suave">
                    {contarPalavras(j.comentario)} palavras · {tempoFalado(j.comentario)}
                  </p>
                  {j.fonte && (
                    <p className="mt-2 text-sm">
                      <span className="font-bold text-tinta">Fonte oficial: </span>
                      <a
                        href={j.fonte.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-roxo underline"
                      >
                        {j.fonte.titulo}
                      </a>
                    </p>
                  )}
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <button
                      onClick={async () =>
                        aoAvisar((await copiarTexto(j.comentario)) ? 'Joia copiada.' : 'Não consegui copiar.')
                      }
                      className="flex items-center justify-center gap-1.5 rounded-card bg-roxo-soft px-2 py-2.5 text-sm font-extrabold text-roxo"
                    >
                      <Copy size={16} /> Copiar
                    </button>
                    <button
                      onClick={() => aoSalvarJoia(j)}
                      disabled={Boolean(salvo)}
                      className="flex items-center justify-center gap-1.5 rounded-card bg-dourado px-2 py-2.5 text-sm font-extrabold text-roxo-deep disabled:opacity-50"
                    >
                      <Bookmark size={16} /> {salvo ? 'Salva' : 'Salvar'}
                    </button>
                    <button
                      onClick={() => aoAlternarJoia(j)}
                      className={`flex items-center justify-center gap-1.5 rounded-card px-2 py-2.5 text-sm font-extrabold ${
                        salvo?.jaComentei ? 'bg-green-50 text-ok' : 'bg-roxo text-white'
                      }`}
                    >
                      <Check size={16} /> {salvo?.jaComentei ? 'Já comentei' : 'Já comentei'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <button
            onClick={() => aoGerarLista(quantidade, extra.trim(), true)}
            disabled={gerando}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-card border border-roxo bg-white px-4 py-3 font-extrabold text-roxo shadow-card disabled:opacity-50"
          >
            {gerando ? <Loader2 size={18} className="girando" /> : <RefreshCw size={18} />}
            Gerar mais joias (sem repetir)
          </button>
        </div>
      )}
    </div>
  );
}

export function TelaFoto({
  gerando,
  aoGerar,
}: {
  gerando: boolean;
  aoGerar: (tema: string, imagemBase64: string, imagemTipo: string) => void;
}) {
  const [previa, setPrevia] = useState('');
  const [base64, setBase64] = useState('');
  const [tema, setTema] = useState('');
  const [erroFoto, setErroFoto] = useState('');
  const entrada = useRef<HTMLInputElement>(null);

  const escolher = (arquivo: File | undefined) => {
    setErroFoto('');
    if (!arquivo) return;
    if (!arquivo.type.startsWith('image/')) {
      setErroFoto('Esse arquivo não é uma imagem. Escolha uma foto ou print da página.');
      return;
    }
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      const max = 1280;
      const escala = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setErroFoto('Não consegui preparar essa imagem. Tente outra foto.');
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dados = canvas.toDataURL('image/jpeg', 0.82);
      setPrevia(dados);
      setBase64(dados.split(',')[1] ?? '');
      URL.revokeObjectURL(url);
    };
    img.onerror = () => setErroFoto('Não consegui abrir essa imagem. Tente outra foto.');
    img.src = url;
  };

  return (
    <div>
      <h2 className="mb-1 flex items-center gap-2 text-lg font-extrabold text-tinta">
        <Camera size={20} className="text-roxo" /> Foto da página ou imagem
      </h2>
      <p className="mb-4 text-sm text-suave">
        Envie a foto da página, um print ou uma imagem da publicação. O app destaca os detalhes,
        liga com o tema e gera o comentário. A imagem é só para o seu uso pessoal.
      </p>
      <input
        ref={entrada}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => escolher(e.target.files?.[0])}
      />
      <button
        onClick={() => entrada.current?.click()}
        className="mb-4 flex w-full flex-col items-center gap-2 rounded-card border-2 border-dashed border-roxo/40 bg-roxo-soft px-4 py-6 font-bold text-roxo"
      >
        <ImagePlus size={28} />
        {previa ? 'Trocar imagem' : 'Escolher imagem do aparelho'}
      </button>
      {erroFoto && <p className="mb-3 text-sm font-semibold text-red-700">{erroFoto}</p>}
      {previa && <img src={previa} alt="Imagem escolhida" className="mb-4 w-full rounded-card shadow-card" />}
      <label className="mb-1 block text-sm font-bold text-tinta">Tema ou pergunta (opcional)</label>
      <textarea
        value={tema}
        onChange={(e) => setTema(e.target.value)}
        rows={3}
        maxLength={3000}
        placeholder="Ex.: o que essa imagem ensina sobre confiar em Jeová?"
        className="mb-4 w-full rounded-card border border-linha bg-white p-3 text-[15px] shadow-card focus:border-roxo"
      />
      <BotaoGerar
        gerando={gerando}
        rotulo="Gerar comentário da imagem"
        desabilitado={!base64}
        aoTocar={() => aoGerar(tema.trim(), base64, 'image/jpeg')}
      />
    </div>
  );
}

function Cronometro() {
  const [segundos, setSegundos] = useState(0);
  const [rodando, setRodando] = useState(false);
  useEffect(() => {
    if (!rodando) return;
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [rodando]);
  const formato = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;
  return (
    <div className="flex items-center gap-3 rounded-card bg-roxo-soft p-3">
      <Timer size={20} className="text-roxo" />
      <span className="text-lg font-extrabold tabular-nums text-roxo-deep">{formato}</span>
      <span className="flex-1 text-xs text-suave">Ensaie falando em voz alta</span>
      <button
        onClick={() => {
          if (rodando) setRodando(false);
          else {
            setSegundos(0);
            setRodando(true);
          }
        }}
        className="flex items-center gap-1 rounded-full bg-roxo px-3 py-1.5 text-sm font-bold text-white"
      >
        {rodando ? <Square size={14} /> : <Play size={14} />}
        {rodando ? 'Parar' : 'Ensaiar'}
      </button>
    </div>
  );
}

function TelaResultado({
  resultado,
  titulo,
  parecido,
  jaSalvo,
  gerando,
  aoSalvar,
  aoOutroAngulo,
  aoAvisar,
}: {
  resultado: Resultado;
  titulo: string;
  parecido: string | null;
  jaSalvo: boolean;
  gerando: boolean;
  aoSalvar: () => void;
  aoOutroAngulo: () => void;
  aoAvisar: (msg: string) => void;
}) {
  const [versao, setVersao] = useState<'profunda' | 'curta' | 'natural'>('profunda');
  const texto = resultado.versoes[versao];
  const rotulos = { profunda: 'Profunda', curta: 'Curta', natural: 'Natural' } as const;

  return (
    <div>
      <h2 className="mb-3 text-lg font-extrabold text-tinta">{titulo}</h2>

      {parecido && (
        <div className="mb-4 flex gap-2 rounded-card border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <TriangleAlert size={18} className="mt-0.5 shrink-0" />
          <p>
            Este comentário ficou parecido com um anterior seu (“{parecido}”). Se quiser variar,
            toque em <strong>Gerar com outro ângulo</strong>.
          </p>
        </div>
      )}

      <div className="mb-3 grid grid-cols-3 gap-1 rounded-card bg-roxo-light p-1">
        {(Object.keys(rotulos) as Array<keyof typeof rotulos>).map((v) => (
          <button
            key={v}
            onClick={() => setVersao(v)}
            className={`rounded-lg py-2 text-sm font-extrabold ${versao === v ? 'bg-white text-roxo shadow-card' : 'text-roxo-deep/70'}`}
          >
            {rotulos[v]}
          </button>
        ))}
      </div>

      <div className="mb-3 rounded-card bg-white p-4 shadow-card">
        <p className="whitespace-pre-line text-[16px] leading-relaxed text-tinta">{texto}</p>
        <p className="mt-3 text-xs font-semibold text-suave">
          {contarPalavras(texto)} palavras · {tempoFalado(texto)}
        </p>
      </div>

      <SeloConferencia conferencia={resultado.conferencia} doCache={resultado.doCache} />
      <div className="mb-4">
        <OuvirEnsaiar texto={texto} />
      </div>

      <div className="mb-5 grid grid-cols-3 gap-2">
        <button
          onClick={async () => aoAvisar((await copiarTexto(texto)) ? 'Comentário copiado.' : 'Não consegui copiar.')}
          className="flex items-center justify-center gap-1.5 rounded-card bg-white px-2 py-3 text-sm font-extrabold text-roxo shadow-card"
        >
          <Copy size={17} /> Copiar
        </button>
        <button
          onClick={() => void compartilharTexto(titulo, texto)}
          className="flex items-center justify-center gap-1.5 rounded-card bg-white px-2 py-3 text-sm font-extrabold text-roxo shadow-card"
        >
          <Share2 size={17} /> Compartilhar
        </button>
        <button
          onClick={aoSalvar}
          disabled={jaSalvo}
          className="flex items-center justify-center gap-1.5 rounded-card bg-dourado px-2 py-3 text-sm font-extrabold text-roxo-deep shadow-card disabled:opacity-50"
        >
          <Bookmark size={17} /> {jaSalvo ? 'Salvo' : 'Salvar'}
        </button>
      </div>

      <button
        onClick={aoOutroAngulo}
        disabled={gerando}
        className="mb-6 flex w-full items-center justify-center gap-2 rounded-card border border-roxo bg-white px-4 py-3 font-extrabold text-roxo shadow-card disabled:opacity-50"
      >
        {gerando ? <Loader2 size={18} className="girando" /> : <RefreshCw size={18} />}
        Gerar com outro ângulo
      </button>

      {resultado.detalhes.length > 0 && (
        <Secao titulo="Detalhes destacados da imagem">
          <ul className="space-y-2 p-4">
            {resultado.detalhes.map((d, i) => (
              <li key={i} className="flex gap-2 text-[15px] leading-snug text-tinta">
                <Sparkles size={16} className="mt-0.5 shrink-0 text-dourado" /> {d}
              </li>
            ))}
          </ul>
        </Secao>
      )}

      <Secao titulo="Base da pesquisa">
        <div className="space-y-4 p-4">
          {resultado.avisoFontes && <p className="text-sm text-suave">{resultado.avisoFontes}</p>}
          {resultado.base.fontes.length > 0 && (
            <div>
              <h4 className="mb-1 text-sm font-extrabold text-tinta">Fontes oficiais</h4>
              <ul className="space-y-1.5">
                {resultado.base.fontes.map((f, i) => (
                  <li key={i}>
                    <a href={f.url} target="_blank" rel="noreferrer" className="text-[15px] font-semibold text-roxo underline">
                      {f.titulo}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {resultado.base.textos.length > 0 && (
            <div>
              <h4 className="mb-1 text-sm font-extrabold text-tinta">Textos bíblicos usados</h4>
              <p className="text-[15px] text-tinta">{resultado.base.textos.join(' · ')}</p>
            </div>
          )}
          {resultado.base.pontos.length > 0 && (
            <div>
              <h4 className="mb-1 text-sm font-extrabold text-tinta">Pontos principais</h4>
              <ul className="list-disc space-y-1 pl-5 text-[15px] leading-snug text-tinta">
                {resultado.base.pontos.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {resultado.base.fontes.length === 0 && resultado.base.textos.length === 0 && resultado.base.pontos.length === 0 && (
            <p className="text-sm text-suave">Sem base registrada desta vez. Confira o comentário com o material do estudo.</p>
          )}
        </div>
      </Secao>
    </div>
  );
}

export function TelaSalvos({
  salvos,
  aoAbrir,
  aoAlternar,
  aoApagar,
  aoModoReuniao,
}: {
  salvos: Salvo[];
  aoAbrir: (s: Salvo) => void;
  aoAlternar: (id: string) => void;
  aoApagar: (id: string) => void;
  aoModoReuniao: () => void;
}) {
  if (salvos.length === 0) {
    return (
      <div className="rounded-card bg-white p-5 text-center shadow-card">
        <Bookmark size={32} className="mx-auto mb-2 text-roxo" />
        <h2 className="mb-1 text-base font-extrabold text-tinta">Nenhum comentário salvo ainda</h2>
        <p className="text-sm text-suave">
          Gere um comentário e toque em Salvar. Eles ficam só neste aparelho e ajudam o app a não
          repetir comentários.
        </p>
      </div>
    );
  }
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-extrabold text-tinta">Comentários salvos</h2>
        <button onClick={aoModoReuniao} className="flex items-center gap-1.5 rounded-full bg-roxo px-3 py-1.5 text-sm font-bold text-white">
          <BookOpen size={15} /> Modo reunião
        </button>
      </div>
      <div className="space-y-3">
        {salvos.map((s) => (
          <div key={s.id} className="rounded-card bg-white p-4 shadow-card">
            <button onClick={() => aoAbrir(s)} className="block w-full text-left">
              <p className="text-[15px] font-extrabold text-tinta">{s.titulo}</p>
              <p className="mt-1 line-clamp-3 text-sm leading-snug text-suave">{s.resultado.versoes.curta}</p>
            </button>
            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={() => aoAlternar(s.id)}
                className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-extrabold ${
                  s.jaComentei ? 'bg-green-50 text-ok' : 'bg-roxo-soft text-roxo'
                }`}
              >
                <Check size={14} /> {s.jaComentei ? 'Já comentei' : 'Marcar já comentei'}
              </button>
              <button
                onClick={() => aoApagar(s.id)}
                className="ml-auto flex items-center gap-1 rounded-full bg-red-50 px-3 py-1.5 text-xs font-extrabold text-red-700"
              >
                <Trash2 size={14} /> Apagar
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TelaReuniao({ salvos, semana, aoAlternar, aoAvisar }: { salvos: Salvo[]; semana: SemanaDados; aoAlternar: (id: string) => void; aoAvisar: (m: string) => void }) {
  const ordem = [...semana.meioSemana, ...semana.fimSemana].map((p) => p.id);
  const ordenados = [...salvos].sort((a, b) => {
    const ia = a.parteId ? ordem.indexOf(a.parteId) : 999;
    const ib = b.parteId ? ordem.indexOf(b.parteId) : 999;
    return ia - ib || b.criadoEm.localeCompare(a.criadoEm);
  });
  const [indice, setIndice] = useState(0);
  const [fonte, setFonte] = useState(() => lerPrefs().fonteReuniao);
  const atual = ordenados[Math.min(indice, Math.max(0, ordenados.length - 1))];

  // Tela acesa durante a reunião (item 9); desliga ao sair.
  useEffect(() => {
    void manterTelaAcesa(true).catch(() => undefined);
    return () => {
      void manterTelaAcesa(false).catch(() => undefined);
      void pararFala().catch(() => undefined);
    };
  }, []);

  const ajustarFonte = (delta: number) => {
    const nova = Math.min(30, Math.max(15, fonte + delta));
    setFonte(nova);
    gravarPrefs({ ...lerPrefs(), fonteReuniao: nova });
  };

  return (
    <div>
      <h2 className="mb-1 text-lg font-extrabold text-tinta">Modo reunião</h2>
      <p className="mb-4 text-sm text-suave">
        Tela acesa, letra grande, na ordem da reunião e funciona sem internet com o que já foi
        gerado e salvo. Marque conforme comentar.
      </p>
      <div className="mb-4 flex items-center gap-2 rounded-card bg-white p-3 shadow-card">
        <span className="flex-1 text-sm font-bold text-tinta">Tamanho da letra</span>
        <button onClick={() => ajustarFonte(-2)} className="rounded-full bg-roxo-soft px-3 py-1.5 text-sm font-extrabold text-roxo">A−</button>
        <span className="w-10 text-center text-sm font-extrabold text-tinta">{fonte}px</span>
        <button onClick={() => ajustarFonte(2)} className="rounded-full bg-roxo-soft px-3 py-1.5 text-sm font-extrabold text-roxo">A+</button>
      </div>
      {ordenados.length === 0 || !atual ? (
        <div className="rounded-card bg-white p-5 text-center shadow-card">
          <p className="text-sm text-suave">Nenhum comentário salvo ainda. Prepare na tela Semana e salve para aparecer aqui.</p>
        </div>
      ) : (
        <div>
          <p className="mb-2 text-center text-sm font-extrabold text-roxo">
            Comentário {Math.min(indice + 1, ordenados.length)} de {ordenados.length}
          </p>
          <div className={`rounded-card bg-white p-5 shadow-card ${atual.jaComentei ? 'opacity-55' : ''}`}>
            <p className="mb-2 text-sm font-extrabold uppercase tracking-wide text-roxo">{atual.titulo}</p>
            <p className="whitespace-pre-line leading-relaxed text-tinta" style={{ fontSize: fonte }}>
              {atual.resultado.versoes.profunda}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => aoAlternar(atual.id)}
                className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-extrabold ${
                  atual.jaComentei ? 'bg-green-50 text-ok' : 'bg-roxo text-white'
                }`}
              >
                <Check size={16} /> {atual.jaComentei ? 'Já comentei' : 'Marcar já comentei'}
              </button>
              <button
                onClick={() => void falarTexto(atual.resultado.versoes.profunda).catch((e) => aoAvisar(e instanceof Error ? e.message : 'Não consegui ler em voz alta.'))}
                className="flex items-center gap-1.5 rounded-full bg-roxo-soft px-4 py-2 text-sm font-extrabold text-roxo"
              >
                <Volume2 size={16} /> Ouvir
              </button>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              onClick={() => setIndice((i) => Math.max(0, i - 1))}
              disabled={indice === 0}
              className="flex items-center justify-center gap-1 rounded-card bg-white px-3 py-3 font-extrabold text-roxo shadow-card disabled:opacity-40"
            >
              <ChevronLeft size={18} /> Anterior
            </button>
            <button
              onClick={() => setIndice((i) => Math.min(ordenados.length - 1, i + 1))}
              disabled={indice >= ordenados.length - 1}
              className="flex items-center justify-center gap-1 rounded-card bg-roxo px-3 py-3 font-extrabold text-white shadow-card disabled:opacity-40"
            >
              Próximo <ChevronRight size={18} />
            </button>
          </div>
          <div className="mt-5 space-y-2">
            {ordenados.map((s, i) => (
              <button
                key={s.id}
                onClick={() => setIndice(i)}
                className={`flex w-full items-center gap-2 rounded-card p-3 text-left text-sm font-semibold shadow-card ${
                  i === indice ? 'bg-roxo-soft text-roxo-deep' : 'bg-white text-tinta'
                } ${s.jaComentei ? 'opacity-55' : ''}`}
              >
                {s.jaComentei ? <Check size={16} className="shrink-0 text-ok" /> : <Bookmark size={16} className="shrink-0 text-roxo" />}
                <span className="min-w-0 flex-1 truncate">{s.titulo}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mt-5">
        <Cronometro />
      </div>
    </div>
  );
}

function CampoChave({
  rotulo,
  valor,
  aoMudar,
  placeholder,
}: {
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
  placeholder: string;
}) {
  const [mostrar, setMostrar] = useState(false);
  return (
    <div className="mb-4">
      <label className="mb-1 flex items-center gap-1 text-sm font-bold text-tinta">
        <KeyRound size={16} /> {rotulo}
      </label>
      <div className="flex gap-2">
        <input
          type={mostrar ? 'text' : 'password'}
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-card border border-linha bg-white p-3 text-[15px] shadow-card focus:border-roxo"
        />
        <button
          onClick={() => setMostrar((m) => !m)}
          aria-label={mostrar ? 'Esconder chave' : 'Mostrar chave'}
          className="shrink-0 rounded-card bg-white px-3 text-roxo shadow-card"
        >
          {mostrar ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </div>
    </div>
  );
}

function TelaAjustes({
  chaves,
  salvos,
  semana,
  estilo,
  aoSalvar,
  aoImportar,
  aoAvisar,
}: {
  chaves: Chaves;
  salvos: Salvo[];
  semana: SemanaDados;
  estilo: ReturnType<typeof analisarEstilo>;
  aoSalvar: (c: Chaves) => void;
  aoImportar: (salvos: Salvo[], chaves?: Chaves) => void;
  aoAvisar: (msg: string) => void;
}) {
  const [gemini, setGemini] = useState(chaves.gemini);
  const [openrouter, setOpenrouter] = useState(chaves.openrouter);
  const [preferido, setPreferido] = useState<Chaves['preferido']>(chaves.preferido);
  const [versaoAtual, setVersaoAtual] = useState(FALLBACK_VERSION_NAME);
  const [verificando, setVerificando] = useState(false);
  const entradaArquivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void getCurrentVersion().then((v) => {
      if (v) setVersaoAtual(v.versionName);
    });
  }, []);

  const verificarAtualizacao = async () => {
    setVerificando(true);
    try {
      const resultado = await checkForUpdate();
      if (resultado.status === 'available') {
        requestUpdatePrompt(resultado.manifest, resultado.forced);
      } else if (resultado.status === 'up-to-date') {
        aoAvisar(`Você já está na versão mais nova (${resultado.current.versionName}).`);
      } else if (resultado.status === 'unsupported') {
        aoAvisar('A atualização automática funciona no aplicativo Android instalado.');
      } else {
        aoAvisar(`Não consegui verificar agora: ${resultado.message}`);
      }
    } finally {
      setVerificando(false);
    }
  };

  // Um toque: cola a chave copiada e já coloca no campo certo.
  const colarDaArea = async () => {
    try {
      const texto = (await navigator.clipboard.readText()).trim();
      if (!texto) {
        aoAvisar('A área de transferência está vazia. Copie a chave e toque de novo.');
        return;
      }
      const provedor = detectarProvedor(texto);
      if (provedor === 'gemini') {
        setGemini(texto);
        aoAvisar('Chave do Gemini colada. Agora toque em Salvar.');
      } else if (provedor === 'openrouter') {
        setOpenrouter(texto);
        aoAvisar('Chave do OpenRouter colada. Agora toque em Salvar.');
      } else {
        aoAvisar('O que foi copiado não parece uma chave do Gemini nem do OpenRouter. Confira e tente de novo.');
      }
    } catch {
      aoAvisar('Não consegui ler a área de transferência. Toque no campo da chave, segure e escolha Colar.');
    }
  };

  // Importar de um arquivo de texto/JSON escolhido pelo usuário.
  const importarArquivo = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    try {
      const texto = await arquivo.text();
      const achouGemini = texto.match(/(AIza[\w-]{20,}|AQ\.[\w.-]{20,})/)?.[1];
      const achouOpenRouter = texto.match(/(sk-or-[\w-]{20,})/)?.[1];
      if (!achouGemini && !achouOpenRouter) {
        aoAvisar('Não achei nenhuma chave do Gemini ou do OpenRouter nesse arquivo.');
        return;
      }
      if (achouGemini) setGemini(achouGemini);
      if (achouOpenRouter) setOpenrouter(achouOpenRouter);
      aoAvisar('Chave importada do arquivo. Agora toque em Salvar.');
    } catch {
      aoAvisar('Não consegui ler esse arquivo. Tente colar a chave.');
    }
  };

  const salvar = () => {
    let g = gemini.trim();
    let o = openrouter.trim();
    // Se colou no campo trocado, arruma sozinho pelo formato da chave.
    if (g && detectarProvedor(g) === 'openrouter' && !o) {
      o = g;
      g = '';
      setGemini('');
      setOpenrouter(o);
      aoAvisar('Essa chave é do OpenRouter — guardei no campo certo, só neste celular.');
    } else if (o && detectarProvedor(o) === 'gemini' && !g) {
      g = o;
      o = '';
      setOpenrouter('');
      setGemini(g);
      aoAvisar('Essa chave é do Gemini — guardei no campo certo, só neste celular.');
    }
    aoSalvar({ gemini: g, openrouter: o, preferido });
  };

  const apagar = () => {
    setGemini('');
    setOpenrouter('');
    aoSalvar({ gemini: '', openrouter: '', preferido });
    aoAvisar('Chaves apagadas deste celular.');
  };

  const opcoes: Array<{ valor: Chaves['preferido']; rotulo: string }> = [
    { valor: 'auto', rotulo: 'Automático (Gemini primeiro)' },
    { valor: 'gemini', rotulo: 'Gemini primeiro' },
    { valor: 'openrouter', rotulo: 'OpenRouter primeiro' },
  ];

  return (
    <div>
      <h2 className="mb-1 flex items-center gap-2 text-lg font-extrabold text-tinta">
        <Settings size={20} className="text-roxo" /> Ajustes
      </h2>
      <p className="mb-4 text-sm leading-relaxed text-suave">
        Para gerar comentários, o app usa a <strong>sua chave gratuita</strong> de IA, direto deste
        celular — sem servidor nosso e sem custo. Cole uma das duas (ou as duas: se uma falhar, o
        app tenta a outra).
      </p>

      <div className="mb-5 flex gap-2 rounded-card border border-green-200 bg-green-50 p-3 text-sm leading-relaxed text-green-900">
        <ShieldCheck size={20} className="mt-0.5 shrink-0" />
        <p>
          A chave fica <strong>só neste celular</strong>, nunca vai dentro do APK e não é enviada
          para nenhum servidor nosso. Mesmo assim, trate como senha: não compartilhe o aparelho
          desbloqueado nem mande a chave para ninguém.
        </p>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-2">
        <button
          onClick={() => void colarDaArea()}
          className="flex w-full items-center justify-center gap-2 rounded-card bg-dourado px-4 py-3.5 text-base font-extrabold text-roxo-deep shadow-card"
        >
          <ClipboardPaste size={20} /> Colar chave da área de transferência
        </button>
        <input
          ref={entradaArquivo}
          type="file"
          accept=".txt,.json,text/plain,application/json"
          className="hidden"
          onChange={(e) => void importarArquivo(e.target.files?.[0])}
        />
        <button
          onClick={() => entradaArquivo.current?.click()}
          className="flex w-full items-center justify-center gap-2 rounded-card border border-roxo bg-white px-4 py-3 font-extrabold text-roxo shadow-card"
        >
          <FileUp size={18} /> Importar chave de um arquivo
        </button>
        <p className="text-center text-xs text-suave">
          Copie a chave no site, volte aqui e toque em colar — o app reconhece sozinho se é Gemini
          ou OpenRouter.
        </p>
      </div>

      <CampoChave
        rotulo="Chave gratuita do Gemini (principal, aceita imagem)"
        valor={gemini}
        aoMudar={setGemini}
        placeholder="Cole a chave do Google AI Studio"
      />
      <p className="-mt-2 mb-4 text-xs leading-relaxed text-suave">
        Para pegar: abra{' '}
        <a
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noreferrer"
          className="font-bold text-roxo underline"
        >
          aistudio.google.com/apikey <ExternalLink size={12} className="inline" />
        </a>{' '}
        com sua conta Google, toque em “Create API key”, copie e cole aqui. É gratuito, sem cartão.
      </p>

      <CampoChave
        rotulo="Chave gratuita do OpenRouter (reserva)"
        valor={openrouter}
        aoMudar={setOpenrouter}
        placeholder="Cole a chave do OpenRouter (sk-or-…)"
      />
      <p className="-mt-2 mb-5 text-xs leading-relaxed text-suave">
        Para pegar: abra{' '}
        <a
          href="https://openrouter.ai/keys"
          target="_blank"
          rel="noreferrer"
          className="font-bold text-roxo underline"
        >
          openrouter.ai/keys <ExternalLink size={12} className="inline" />
        </a>
        , crie uma chave e cole aqui. O app só usa modelos gratuitos (IDs :free) — não compre
        créditos.
      </p>

      <label className="mb-2 block text-sm font-bold text-tinta">Qual usar primeiro?</label>
      <div className="mb-5 space-y-2">
        {opcoes.map((op) => (
          <button
            key={op.valor}
            onClick={() => setPreferido(op.valor)}
            className={`w-full rounded-card border p-3 text-left text-[15px] font-semibold shadow-card ${
              preferido === op.valor
                ? 'border-roxo bg-roxo-soft text-roxo-deep'
                : 'border-linha bg-white text-tinta'
            }`}
          >
            {op.rotulo}
          </button>
        ))}
      </div>

      <button
        onClick={salvar}
        className="mb-3 flex w-full items-center justify-center gap-2 rounded-card bg-roxo px-4 py-3.5 text-base font-extrabold text-white shadow-card"
      >
        <Check size={20} /> Salvar chave neste celular
      </button>
      {(chaves.gemini || chaves.openrouter) && (
        <button
          onClick={apagar}
          className="flex w-full items-center justify-center gap-2 rounded-card border border-red-200 bg-red-50 px-4 py-3 font-extrabold text-red-700 shadow-card"
        >
          <Trash2 size={18} /> Apagar chave deste celular
        </button>
      )}

      <div className="mt-6 rounded-card bg-white p-4 shadow-card">
        <h3 className="mb-1 text-sm font-extrabold text-tinta">Atualização do aplicativo</h3>
        <p className="mb-3 text-xs leading-relaxed text-suave">
          Versão instalada: {versaoAtual}. Quando sair versão nova, o app avisa ao abrir e
          atualiza por aqui mesmo, sem baixar arquivo na mão e sem perder seus comentários
          salvos nem sua chave.
        </p>
        <button
          onClick={() => void verificarAtualizacao()}
          disabled={verificando}
          className="flex w-full items-center justify-center gap-2 rounded-card border border-roxo bg-white px-4 py-3 font-extrabold text-roxo disabled:opacity-50"
        >
          {verificando ? <Loader2 size={18} className="girando" /> : <RefreshCw size={18} />}
          {verificando ? 'Verificando…' : 'Verificar atualizações'}
        </button>
      </div>

      <AjustesExtras
        salvos={salvos}
        semana={semana}
        estilo={estilo}
        aoImportar={aoImportar}
        aoAvisar={aoAvisar}
      />

      <p className="mt-5 text-xs leading-relaxed text-suave">
        Semana, comentários salvos, histórico e configurações ficam guardados só neste aparelho e
        funcionam sem internet. Internet só é usada para pesquisar nas fontes oficiais
        (jw.org / Biblioteca On-line) e gerar o comentário com a sua chave.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// v1.1.0 — componentes novos (itens 2, 3, 4, 5)
// ---------------------------------------------------------------------------

function SeloConferencia({ conferencia, doCache }: { conferencia?: Conferencia; doCache?: boolean }) {
  if (!conferencia && !doCache) return null;
  const cores =
    conferencia?.estado === 'com-fontes' && conferencia.alertas.length === 0
      ? 'border-green-200 bg-green-50 text-green-900'
      : conferencia?.estado === 'so-material'
        ? 'border-amber-200 bg-amber-50 text-amber-900'
        : 'border-red-200 bg-red-50 text-red-900';
  return (
    <div className={`mb-4 rounded-card border p-3 text-sm leading-relaxed ${cores}`}>
      {conferencia && (
        <p className="flex gap-2">
          <ShieldCheck size={18} className="mt-0.5 shrink-0" />
          <span>
            <strong>Conferência de fidelidade:</strong> {conferencia.rotulo}.
          </span>
        </p>
      )}
      {conferencia?.alertas.map((a, i) => (
        <p key={i} className="mt-1 flex gap-2 font-semibold">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" /> {a}
        </p>
      ))}
      {doCache && <p className="mt-1 text-xs font-semibold">Reaproveitado do cache deste aparelho — sem nova geração.</p>}
    </div>
  );
}

function OuvirEnsaiar({ texto }: { texto: string }) {
  const [falando, setFalando] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [ensaio, setEnsaio] = useState<{ duracao: number } | null>(null);
  const [erroVoz, setErroVoz] = useState('');
  const alvo = Math.max(10, Math.round((contarPalavras(texto) / 130) * 60));

  useEffect(() => {
    if (!gravando) return;
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [gravando]);

  useEffect(() => () => void pararFala().catch(() => undefined), []);

  const ouvir = async () => {
    setErroVoz('');
    if (falando) {
      await pararFala().catch(() => undefined);
      setFalando(false);
      return;
    }
    setFalando(true);
    try {
      await falarTexto(texto);
    } catch (e) {
      setErroVoz(e instanceof Error ? e.message : 'Não consegui ler em voz alta neste aparelho.');
    } finally {
      setFalando(false);
    }
  };

  const gravar = async () => {
    setErroVoz('');
    if (!gravando) {
      try {
        await iniciarGravacao();
        setSegundos(0);
        setEnsaio(null);
        setGravando(true);
      } catch (e) {
        setErroVoz(e instanceof Error ? e.message : 'Não consegui gravar neste aparelho.');
      }
      return;
    }
    try {
      const r = await pararGravacao();
      setEnsaio({ duracao: r.duracaoSegundos || segundos });
    } catch (e) {
      setErroVoz(e instanceof Error ? e.message : 'Não consegui parar a gravação.');
    } finally {
      setGravando(false);
    }
  };

  return (
    <div className="rounded-card bg-roxo-soft p-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => void ouvir()}
          className="flex items-center justify-center gap-1.5 rounded-card bg-white px-2 py-2.5 text-sm font-extrabold text-roxo shadow-card"
        >
          {falando ? <Square size={16} /> : <Volume2 size={16} />}
          {falando ? 'Parar leitura' : 'Ouvir comentário'}
        </button>
        <button
          onClick={() => void gravar()}
          className={`flex items-center justify-center gap-1.5 rounded-card px-2 py-2.5 text-sm font-extrabold shadow-card ${
            gravando ? 'bg-red-600 text-white' : 'bg-roxo text-white'
          }`}
        >
          <Mic size={16} />
          {gravando ? `Gravando ${segundos}s — parar` : 'Ensaiar gravando'}
        </button>
      </div>
      <p className="mt-2 text-xs text-suave">
        Tempo alvo deste comentário: cerca de {alvo} segundos falando.
      </p>
      {ensaio && (
        <div className="mt-2 flex items-center gap-2">
          <p className={`flex-1 text-sm font-bold ${ensaio.duracao > alvo + 10 ? 'text-red-700' : 'text-ok'}`}>
            Seu ensaio: {ensaio.duracao}s
            {ensaio.duracao > alvo + 10
              ? ` — passou do alvo (${alvo}s). Tente a versão curta ou fale um pouco mais direto.`
              : ' — dentro do tempo. Muito bom!'}
          </p>
          <button
            onClick={() => void reproduzirGravacao().catch((e) => setErroVoz(e instanceof Error ? e.message : 'Não consegui reproduzir.'))}
            className="flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1.5 text-sm font-extrabold text-roxo shadow-card"
          >
            <Play size={14} /> Ouvir ensaio
          </button>
        </div>
      )}
      {erroVoz && <p className="mt-2 text-sm font-semibold text-red-700">{erroVoz}</p>}
    </div>
  );
}

function TelaTres({
  tres,
  titulo,
  gerando,
  aoSalvar,
  aoGerarMais,
  aoAvisar,
}: {
  tres: ResultadoTres;
  titulo: string;
  gerando: boolean;
  aoSalvar: (c: ComentarioTres, jaComentei?: boolean) => void;
  aoGerarMais: () => void;
  aoAvisar: (msg: string) => void;
}) {
  return (
    <div>
      <h2 className="mb-1 text-lg font-extrabold text-tinta">{titulo}</h2>
      <p className="mb-4 text-sm text-suave">
        Três comentários diferentes para a mesma pergunta — escolha o que combina com você.
      </p>
      {tres.avisoFontes && <p className="mb-3 text-xs leading-relaxed text-suave">{tres.avisoFontes}</p>}
      <div className="space-y-3">
        {tres.comentarios.map((c, i) => (
          <article key={`${c.rotulo}-${i}`} className="rounded-card bg-white p-4 shadow-card">
            <p className="text-xs font-extrabold uppercase tracking-wide text-roxo">{c.rotulo}</p>
            <h4 className="mb-2 mt-0.5 text-[16px] font-extrabold leading-snug text-tinta">{c.titulo}</h4>
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-tinta">{c.texto}</p>
            <p className="mt-2 text-xs font-semibold text-suave">
              {contarPalavras(c.texto)} palavras · {tempoFalado(c.texto)}
            </p>
            <div className="mt-3">
              <SeloConferencia conferencia={c.conferencia} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={async () => aoAvisar((await copiarTexto(c.texto)) ? 'Comentário copiado.' : 'Não consegui copiar.')}
                className="flex items-center justify-center gap-1.5 rounded-card bg-roxo-soft px-2 py-2.5 text-sm font-extrabold text-roxo"
              >
                <Copy size={16} /> Copiar
              </button>
              <button
                onClick={() => aoSalvar(c)}
                className="flex items-center justify-center gap-1.5 rounded-card bg-dourado px-2 py-2.5 text-sm font-extrabold text-roxo-deep"
              >
                <Bookmark size={16} /> Salvar
              </button>
              <button
                onClick={() => aoSalvar(c, true)}
                className="flex items-center justify-center gap-1.5 rounded-card bg-roxo px-2 py-2.5 text-sm font-extrabold text-white"
              >
                <Check size={16} /> Já comentei
              </button>
            </div>
          </article>
        ))}
      </div>
      <button
        onClick={aoGerarMais}
        disabled={gerando}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-card border border-roxo bg-white px-4 py-3 font-extrabold text-roxo shadow-card disabled:opacity-50"
      >
        {gerando ? <Loader2 size={18} className="girando" /> : <RefreshCw size={18} />}
        Gerar mais 3 (sem repetir)
      </button>
      {tres.base.fontes.length > 0 && (
        <div className="mt-5">
          <Secao titulo="Base da pesquisa">
            <div className="space-y-2 p-4">
              {tres.base.fontes.map((f, i) => (
                <p key={i}>
                  <a href={f.url} target="_blank" rel="noreferrer" className="text-[15px] font-semibold text-roxo underline">
                    {f.titulo}
                  </a>
                </p>
              ))}
              {tres.base.textos.length > 0 && (
                <p className="text-[15px] text-tinta">Textos: {tres.base.textos.join(' · ')}</p>
              )}
            </div>
          </Secao>
        </div>
      )}
    </div>
  );
}

// Estudo de A Sentinela parágrafo por parágrafo: o conteúdo é buscado no
// aparelho, direto da Biblioteca On-line (uso pessoal), e fica só em cache
// local — nada embutido no APK, nada no backup, sempre com link oficial.
function TelaEstudo({
  semana,
  salvos,
  gerando,
  tresPorGrupo,
  gerandoGrupo,
  aoGerarTres,
  aoPrepararGrupo,
  aoGerarUm,
  aoSalvarTres,
  aoAlternar,
  aoAvisar,
}: {
  semana: SemanaDados;
  salvos: Salvo[];
  gerando: boolean;
  tresPorGrupo: Record<string, ResultadoTres>;
  gerandoGrupo: string | null;
  aoGerarTres: (artigo: ArtigoEstudo, grupo: GrupoEstudo, mais: boolean) => Promise<boolean>;
  aoPrepararGrupo: (artigo: ArtigoEstudo, grupo: GrupoEstudo) => Promise<boolean>;
  aoGerarUm: (artigo: ArtigoEstudo, grupo: GrupoEstudo) => void;
  aoSalvarTres: (
    artigo: ArtigoEstudo,
    grupo: GrupoEstudo,
    tres: ResultadoTres,
    c: ComentarioTres,
    jaComentei: boolean,
  ) => void;
  aoAlternar: (id: string) => void;
  aoAvisar: (msg: string) => void;
}) {
  const parte = semana.fimSemana.find((p) => p.id === 'estudo-sentinela');
  const url = parte?.fonteUrl ?? '';
  const [artigo, setArtigo] = useState<ArtigoEstudo | null>(null);
  const [editarArtigo,setEditarArtigo]=useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erroEstudo, setErroEstudo] = useState('');
  const [avisoEstudo, setAvisoEstudo] = useState('');
  const [grupoAberto, setGrupoAberto] = useState<number | null>(null);
  const [fonte, setFonte] = useState(() => lerPrefs().fonteEstudo);
  const [preparandoTodos, setPreparandoTodos] = useState(false);
  const [progressoTodos, setProgressoTodos] = useState<{ feitos: number; total: number } | null>(null);
  const pararTodos = useRef(false);

  const carregar = useCallback(
    async (forcar = false) => {
      if (!url) {
        setCarregando(false);
        setErroEstudo(
          'Ainda não tenho o link oficial do artigo desta semana. Atualize a semana na tela Semana e tente de novo.',
        );
        return;
      }
      setCarregando(true);
      setErroEstudo('');
      try {
        const { artigo: dados, aviso } = await obterArtigo(httpDoAparelho(), url, forcar);
        setArtigo(dados);
        setAvisoEstudo(aviso);
      } catch (e) {
        setErroEstudo(
          e instanceof Error
            ? e.message
            : 'Não consegui montar o estudo a partir da página oficial.',
        );
      } finally {
        setCarregando(false);
      }
    },
    [url],
  );

  useEffect(() => {
    setGrupoAberto(null);setArtigo(null);
    void carregar();
  }, [carregar]);

  const ajustarFonte = (delta: number) => {
    const nova = Math.min(26, Math.max(14, fonte + delta));
    setFonte(nova);
    gravarPrefs({ ...lerPrefs(), fonteEstudo: nova });
  };

  const gruposPreparados = useMemo(() => {
    const prefixo = `estudo-sentinela-${semana.chave}-`;
    return new Set(
      salvos
        .map((s) => s.parteId)
        .filter((p): p is string => Boolean(p && p.startsWith(prefixo)))
        .map((p) => p.slice(prefixo.length)),
    );
  }, [salvos, semana.chave]);

  const prepararTodos = async () => {
    if (!artigo) return;
    const pendentes = artigo.grupos.filter((g) => !gruposPreparados.has(g.id));
    if (pendentes.length === 0) {
      aoAvisar('Todos os parágrafos já estão preparados e salvos.');
      return;
    }
    pararTodos.current = false;
    setPreparandoTodos(true);
    setProgressoTodos({ feitos: 0, total: pendentes.length });
    let feitos = 0;
    for (const grupo of pendentes) {
      if (pararTodos.current) break;
      const ok = await aoPrepararGrupo(artigo, grupo);
      if (!ok) break;
      feitos += 1;
      setProgressoTodos({ feitos, total: pendentes.length });
    }
    setPreparandoTodos(false);
    aoAvisar(
      pararTodos.current
        ? `Preparação pausada: ${feitos} de ${pendentes.length} parágrafos prontos e salvos.`
        : `Estudo preparado: ${feitos} de ${pendentes.length} parágrafos prontos e salvos.`,
    );
  };

  const faixa = (grupo: GrupoEstudo) =>
    grupo.numeros.length > 1
      ? `Parágrafos ${grupo.numeros[0]}-${grupo.numeros[grupo.numeros.length - 1]}`
      : `Parágrafo ${grupo.numeros[0]}`;

  const quadro = (q: ArtigoEstudo['quadros'][number], chave: string) => (
    <div key={chave} className="mb-3 rounded-card border border-dourado bg-dourado-soft p-4">
      <h4 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-[#8A6414]">{q.titulo}</h4>
      {q.paragrafos.map((p, i) => (
        <p key={i} className="mb-2 leading-relaxed text-tinta last:mb-0" style={{ fontSize: fonte }}>
          {p}
        </p>
      ))}
    </div>
  );

  const detalheGrupo = (grupo: GrupoEstudo, indice: number) => {
    const tres = tresPorGrupo[semana.chave+':'+grupo.id];
    const gerandoEste = gerandoGrupo === grupo.id;
    const salvosDoGrupo = salvos.filter(
      (s) => s.parteId === parteIdDoGrupo(semana.chave, grupo),
    );
    return (
      <div>
        <button
          onClick={() => setGrupoAberto(null)}
          className="mb-3 flex items-center gap-1 text-sm font-semibold text-roxo"
        >
          <ChevronLeft size={18} /> Todos os parágrafos
        </button>
        <article className="rounded-card bg-white p-4 shadow-card">
          {grupo.subtitulo && (
            <p className="mb-1 text-xs font-extrabold uppercase tracking-wider text-roxo">{grupo.subtitulo}</p>
          )}
          <h3 className="text-base font-extrabold text-tinta">{faixa(grupo)}</h3>
          <p className="mb-3 mt-1 font-semibold leading-relaxed text-roxo-deep" style={{ fontSize: fonte }}>
            {grupo.numeros.join('-')}. {grupo.pergunta}
          </p>
          {grupo.paragrafos.map((p) => (
            <div key={p.numero} className="mb-3">
              <p className="leading-relaxed text-tinta" style={{ fontSize: fonte }}>
                <sup className="mr-1 font-extrabold text-roxo">{p.numero}</sup>
                {p.texto}
              </p>
              {p.referencias.length > 0 && (
                <p className="mt-1 text-xs font-semibold text-suave">
                  Textos citados: {p.referencias.join(' · ')}
                </p>
              )}
              {p.legenda && (
                <p className="mt-2 rounded-card bg-roxo-soft p-3 text-sm italic leading-relaxed text-roxo-deep">
                  Imagem: {p.legenda}
                </p>
              )}
            </div>
          ))}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              onClick={() => artigo && void aoGerarTres(artigo, grupo, false)}
              disabled={gerando}
              className="flex items-center justify-center gap-1.5 rounded-card bg-roxo px-2 py-3 text-sm font-extrabold text-white disabled:opacity-50"
            >
              {gerandoEste ? <Loader2 size={16} className="girando" /> : <Sparkles size={16} />}
              {gerandoEste ? 'Gerando…' : 'Gerar 3 comentários'}
            </button>
            <button
              onClick={() => artigo && aoGerarUm(artigo, grupo)}
              disabled={gerando}
              className="flex items-center justify-center gap-1.5 rounded-card border border-roxo bg-white px-2 py-3 text-sm font-extrabold text-roxo disabled:opacity-50"
            >
              <Sparkles size={16} /> 1 comentário profundo
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-suave">
            Os comentários são sugestões de IA com o conteúdo fornecido por você, com
            selo de conferência. Confira antes de comentar.
          </p>
        </article>

        {salvosDoGrupo.length > 0 && (
          <div className="mt-4">
            <h4 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-roxo">
              Seus comentários salvos deste parágrafo
            </h4>
            <div className="space-y-3">
              {salvosDoGrupo.map((s) => (
                <article key={s.id} className={`rounded-card bg-white p-4 shadow-card ${s.jaComentei ? 'opacity-55' : ''}`}>
                  <p className="mb-1 text-xs font-extrabold uppercase tracking-wide text-roxo">{s.titulo}</p>
                  <p className="whitespace-pre-line text-[15px] leading-relaxed text-tinta">
                    {s.resultado.versoes.profunda}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() => aoAlternar(s.id)}
                      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-extrabold ${
                        s.jaComentei ? 'bg-green-50 text-ok' : 'bg-roxo text-white'
                      }`}
                    >
                      <Check size={15} /> {s.jaComentei ? 'Já comentei' : 'Marcar já comentei'}
                    </button>
                    <button
                      onClick={async () =>
                        aoAvisar((await copiarTexto(s.resultado.versoes.profunda)) ? 'Comentário copiado.' : 'Não consegui copiar.')
                      }
                      className="flex items-center gap-1.5 rounded-full bg-roxo-soft px-3 py-1.5 text-sm font-extrabold text-roxo"
                    >
                      <Copy size={15} /> Copiar
                    </button>
                  </div>
                  <div className="mt-3">
                    <OuvirEnsaiar texto={s.resultado.versoes.profunda} />
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {tres && artigo && (
          <div className="mt-4 space-y-3">
            <h4 className="text-sm font-extrabold uppercase tracking-wide text-roxo">
              Comentários gerados — escolha o seu
            </h4>
            {tres.comentarios.map((c, i) => (
              <article key={`${c.rotulo}-${i}`} className="rounded-card bg-white p-4 shadow-card">
                <p className="text-xs font-extrabold uppercase tracking-wide text-roxo">{c.rotulo}</p>
                <h5 className="mb-2 mt-0.5 text-[16px] font-extrabold leading-snug text-tinta">{c.titulo}</h5>
                <p className="whitespace-pre-line text-[15px] leading-relaxed text-tinta">{c.texto}</p>
                <p className="mt-2 text-xs font-semibold text-suave">
                  {contarPalavras(c.texto)} palavras · {tempoFalado(c.texto)}
                </p>
                <div className="mt-3">
                  <SeloConferencia conferencia={c.conferencia} doCache={tres.doCache} />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={async () => aoAvisar((await copiarTexto(c.texto)) ? 'Comentário copiado.' : 'Não consegui copiar.')}
                    className="flex items-center justify-center gap-1.5 rounded-card bg-roxo-soft px-2 py-2.5 text-sm font-extrabold text-roxo"
                  >
                    <Copy size={16} /> Copiar
                  </button>
                  <button
                    onClick={() => aoSalvarTres(artigo, grupo, tres, c, false)}
                    className="flex items-center justify-center gap-1.5 rounded-card bg-dourado px-2 py-2.5 text-sm font-extrabold text-roxo-deep"
                  >
                    <Bookmark size={16} /> Salvar
                  </button>
                  <button
                    onClick={() => aoSalvarTres(artigo, grupo, tres, c, true)}
                    className="flex items-center justify-center gap-1.5 rounded-card bg-roxo px-2 py-2.5 text-sm font-extrabold text-white"
                  >
                    <Check size={16} /> Já comentei
                  </button>
                </div>
                <div className="mt-3">
                  <OuvirEnsaiar texto={c.texto} />
                </div>
              </article>
            ))}
            <button
              onClick={() => void aoGerarTres(artigo, grupo, true)}
              disabled={gerando}
              className="flex w-full items-center justify-center gap-2 rounded-card border border-roxo bg-white px-4 py-3 font-extrabold text-roxo shadow-card disabled:opacity-50"
            >
              {gerandoEste ? <Loader2 size={18} className="girando" /> : <RefreshCw size={18} />}
              Gerar mais 3 (sem repetir)
            </button>
            {tres.base.fontes.length > 0 && (
              <Secao titulo="Base da pesquisa">
                <div className="space-y-2 p-4">
                  {tres.base.fontes.map((f, i) => (
                    <p key={i}>
                      <a href={f.url} target="_blank" rel="noreferrer" className="text-[15px] font-semibold text-roxo underline">
                        {f.titulo}
                      </a>
                    </p>
                  ))}
                  {tres.base.textos.length > 0 && (
                    <p className="text-[15px] text-tinta">Textos: {tres.base.textos.join(' · ')}</p>
                  )}
                </div>
              </Secao>
            )}
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            onClick={() => {
              setGrupoAberto(Math.max(0, indice - 1));
              window.scrollTo(0, 0);
            }}
            disabled={indice === 0}
            className="flex items-center justify-center gap-1 rounded-card bg-white px-3 py-3 font-extrabold text-roxo shadow-card disabled:opacity-40"
          >
            <ChevronLeft size={18} /> Anterior
          </button>
          <button
            onClick={() => {
              setGrupoAberto(Math.min((artigo?.grupos.length ?? 1) - 1, indice + 1));
              window.scrollTo(0, 0);
            }}
            disabled={!artigo || indice >= artigo.grupos.length - 1}
            className="flex items-center justify-center gap-1 rounded-card bg-roxo px-3 py-3 font-extrabold text-white shadow-card disabled:opacity-40"
          >
            Próximo <ChevronRight size={18} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div>
      <h2 className="mb-1 flex items-center gap-2 text-lg font-extrabold text-tinta">
        <BookOpen size={20} className="text-roxo" /> Estudo de A Sentinela
      </h2>
      <p className="mb-4 text-sm leading-relaxed text-suave">
        Semana de {semana.periodo}. Leia o artigo parágrafo por parágrafo e prepare o comentário
        de cada um. O conteúdo é buscado neste aparelho, direto da Biblioteca On-line, para seu
        uso pessoal.
      </p>

      {carregando && (
        <div className="flex items-center gap-2 rounded-card bg-white p-4 text-sm font-semibold text-suave shadow-card">
          <Loader2 size={18} className="girando text-roxo" /> Buscando o estudo na Biblioteca On-line…
        </div>
      )}

      {url && <div className="mb-3"><button className="rounded-xl bg-roxo-soft text-roxo p-3 w-full" onClick={()=>setEditarArtigo(v=>!v)}>{editarArtigo?'Fechar cadastro':'Cadastrar perguntas e parágrafos'}</button>{(editarArtigo||!artigo)&&<ArticleEditor key={url} url={url} initial={artigo} onSave={a=>{setArtigo(a);setErroEstudo('');setEditarArtigo(false)}}/>}</div>}
      {!carregando && erroEstudo && (
        <div className="rounded-card border border-red-200 bg-red-50 p-4 text-sm leading-relaxed text-red-800">
          <p className="mb-3 flex gap-2">
            <TriangleAlert size={18} className="mt-0.5 shrink-0" /> {erroEstudo}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void carregar(true)}
              className="flex items-center gap-1.5 rounded-full bg-roxo px-4 py-2 font-extrabold text-white"
            >
              <RefreshCw size={15} /> Tentar de novo
            </button>
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-full bg-white px-4 py-2 font-extrabold text-roxo"
              >
                <ExternalLink size={15} /> Abrir na Biblioteca On-line
              </a>
            )}
          </div>
          <p className="mt-3">
            Enquanto isso, você pode ler o artigo na página oficial e colar o parágrafo na tela
            Gerar para preparar o comentário.
          </p>
        </div>
      )}

      {!carregando && artigo && (
        <div>
          {grupoAberto !== null ? (
            <div className="mb-3 flex items-center gap-2 rounded-card bg-roxo-dark px-4 py-3 text-white shadow-card">
              <BookOpen size={18} className="shrink-0 text-dourado-light" />
              <p className="min-w-0 flex-1 truncate text-sm font-extrabold">{artigo.titulo}</p>
              <span className="shrink-0 text-xs font-bold text-roxo-light">
                {gruposPreparados.size}/{artigo.grupos.length} preparados
              </span>
            </div>
          ) : (
          <div className="mb-4 rounded-card bg-roxo-dark p-4 text-white shadow-card">
            {artigo.canticoInicial && <p className="text-xs font-bold uppercase tracking-wider text-dourado-light">{artigo.canticoInicial}</p>}
            <h3 className="mt-1 text-lg font-extrabold leading-snug">{artigo.titulo}</h3>
            {artigo.textoTema && <p className="mt-1 text-sm italic text-roxo-light">{artigo.textoTema}</p>}
            {artigo.objetivo && (
              <p className="mt-2 text-sm leading-relaxed text-roxo-light">
                <strong className="text-white">Objetivo:</strong> {artigo.objetivo}
              </p>
            )}
            <p className="mt-2 text-xs text-roxo-light">
              {artigo.grupos.length} perguntas ·{' '}
              {artigo.grupos.reduce((s, g) => s + g.paragrafos.length, 0)} parágrafos ·{' '}
              {artigo.origem === 'cache' ? 'guardado neste aparelho' : 'cadastrado por você'}
            </p>
            {avisoEstudo && <p className="mt-1 text-xs font-semibold text-dourado-light">{avisoEstudo}</p>}
            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between text-xs font-extrabold">
                <span>
                  {gruposPreparados.size} de {artigo.grupos.length} parágrafos preparados
                </span>
                <span>
                  {artigo.grupos.length > 0
                    ? Math.round((gruposPreparados.size / artigo.grupos.length) * 100)
                    : 0}
                  %
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-dourado transition-all"
                  style={{
                    width: `${artigo.grupos.length > 0 ? (gruposPreparados.size / artigo.grupos.length) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {preparandoTodos ? (
                <button
                  onClick={() => {
                    pararTodos.current = true;
                  }}
                  className="flex items-center gap-2 rounded-full bg-red-600 px-4 py-2 text-sm font-extrabold text-white"
                >
                  <Pause size={15} /> Pausar ({progressoTodos?.feitos ?? 0}/{progressoTodos?.total ?? 0})
                </button>
              ) : (
                <button
                  onClick={() => void prepararTodos()}
                  disabled={gerando}
                  className="flex items-center gap-2 rounded-full bg-dourado px-4 py-2 text-sm font-extrabold text-roxo-deep disabled:opacity-50"
                >
                  <ListChecks size={15} /> Preparar todos os parágrafos
                </button>
              )}
              <a
                href={artigo.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-extrabold text-white"
              >
                <ExternalLink size={15} /> Abrir na Biblioteca On-line
              </a>
              <button
                onClick={() => void carregar(true)}
                className="flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-sm font-extrabold text-white"
              >
                <RefreshCw size={15} /> Atualizar
              </button>
            </div>
          </div>

          )}

          <div className="mb-4 flex items-center gap-2 rounded-card bg-white p-3 shadow-card">
            <span className="flex-1 text-sm font-bold text-tinta">Tamanho da letra da leitura</span>
            <button onClick={() => ajustarFonte(-1)} className="rounded-full bg-roxo-soft px-3 py-1.5 text-sm font-extrabold text-roxo">A−</button>
            <span className="w-10 text-center text-sm font-extrabold text-tinta">{fonte}px</span>
            <button onClick={() => ajustarFonte(1)} className="rounded-full bg-roxo-soft px-3 py-1.5 text-sm font-extrabold text-roxo">A+</button>
          </div>

          {grupoAberto !== null && artigo.grupos[grupoAberto] ? (
            detalheGrupo(artigo.grupos[grupoAberto], grupoAberto)
          ) : (
            <div>
              {artigo.grupos.map((grupo, indice) => (
                <div key={grupo.id}>
                  {artigo.quadros
                    .filter((q) => q.aposGrupo === indice)
                    .map((q, i) => quadro(q, `quadro-${indice}-${i}`))}
                  {grupo.subtitulo && (
                    <h3 className="mb-2 mt-4 text-xs font-extrabold uppercase tracking-wider text-roxo">
                      {grupo.subtitulo}
                    </h3>
                  )}
                  <button
                    onClick={() => {
                      setGrupoAberto(indice);
                      window.scrollTo(0, 0);
                    }}
                    className="mb-2 flex w-full items-center gap-3 rounded-card bg-white p-3 text-left shadow-card"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-roxo-soft text-sm font-extrabold text-roxo">
                      {grupo.numeros.join('-')}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold leading-snug text-tinta">
                        {grupo.pergunta}
                      </span>
                      <span className="block text-xs text-suave">{faixa(grupo)} — toque para ler e preparar</span>
                    </span>
                    {gruposPreparados.has(grupo.id) ? (
                      <span className="flex shrink-0 items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-xs font-bold text-ok">
                        <Check size={14} /> Preparado
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-dourado-soft px-2 py-1 text-xs font-bold text-[#8A6414]">
                        Falta preparar
                      </span>
                    )}
                  </button>
                </div>
              ))}
              {artigo.quadros
                .filter((q) => q.aposGrupo >= artigo.grupos.length)
                .map((q, i) => quadro(q, `quadro-final-${i}`))}
              {artigo.canticoFinal && (
                <p className="mb-2 mt-3 text-center text-sm font-extrabold uppercase tracking-wide text-roxo">
                  {artigo.canticoFinal}
                </p>
              )}
              {artigo.notas.map((nota, i) => (
                <p key={i} className="mb-2 text-xs leading-relaxed text-suave">
                  {nota}
                </p>
              ))}
            </div>
          )}

          <p className="mt-4 text-xs leading-relaxed text-suave">
            Fonte: Biblioteca On-line da Torre de Vigia (wol.jw.org), artigo “{artigo.titulo}”.
            Conteúdo buscado neste aparelho para seu uso pessoal e guardado só aqui; não vai para
            servidor nem para o backup. Confira sempre na fonte oficial:{' '}
            <a href={artigo.url} target="_blank" rel="noreferrer" className="font-semibold text-roxo underline">
              abrir artigo oficial
            </a>
            .
          </p>
        </div>
      )}
    </div>
  );
}

function TelaPreparar({
  semana,
  preparacao,
  preparando,
  totalPartes,
  aoPreparar,
  aoRefazer,
  aoPausar,
  aoSalvarTudo,
  aoRevisar,
}: {
  semana: SemanaDados;
  preparacao: Preparacao | null;
  preparando: boolean;
  totalPartes: number;
  aoPreparar: () => void;
  aoRefazer: () => void;
  aoPausar: () => void;
  aoSalvarTudo: () => void;
  aoRevisar: (item: ItemPreparacao) => void;
}) {
  const itens = preparacao?.itens ?? [];
  const prontas = itens.filter((i) => i.estado === 'pronto').length;
  const faltam = totalPartes - prontas;
  return (
    <div>
      <h2 className="mb-1 flex items-center gap-2 text-lg font-extrabold text-tinta">
        <ListChecks size={20} className="text-roxo" /> Preparar a reunião inteira
      </h2>
      <p className="mb-4 text-sm leading-relaxed text-suave">
        Semana de {semana.periodo} ({semana.leitura}). Um toque gera comentários para todas as{' '}
        {totalPartes} partes comentáveis, na ordem, com fontes oficiais. O que já está pronto não
        é gerado de novo. Pode levar alguns minutos com modelos gratuitos — você pode pausar e
        continuar depois.
      </p>
      <div className="mb-4 rounded-card bg-white p-4 shadow-card">
        <div className="mb-2 flex items-center justify-between text-sm font-extrabold text-tinta">
          <span>
            {prontas} de {totalPartes} partes prontas
          </span>
          <span className="text-roxo">{totalPartes > 0 ? Math.round((prontas / totalPartes) * 100) : 0}%</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-roxo-light">
          <div
            className="h-full rounded-full bg-dourado transition-all"
            style={{ width: `${totalPartes > 0 ? (prontas / totalPartes) * 100 : 0}%` }}
          />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {preparando ? (
            <button
              onClick={aoPausar}
              className="flex items-center justify-center gap-2 rounded-card bg-red-600 px-3 py-3 font-extrabold text-white"
            >
              <Pause size={18} /> Pausar
            </button>
          ) : (
            <button
              onClick={aoPreparar}
              disabled={faltam === 0}
              className="flex items-center justify-center gap-2 rounded-card bg-roxo px-3 py-3 font-extrabold text-white disabled:opacity-50"
            >
              <Sparkles size={18} /> {prontas > 0 ? 'Continuar preparação' : 'Preparar tudo agora'}
            </button>
          )}
          <button
            onClick={aoSalvarTudo}
            disabled={prontas === 0}
            className="flex items-center justify-center gap-2 rounded-card bg-dourado px-3 py-3 font-extrabold text-roxo-deep disabled:opacity-50"
          >
            <Bookmark size={18} /> Salvar tudo
          </button>
        </div>
        {prontas > 0 && !preparando && (
          <button onClick={aoRefazer} className="mt-3 text-sm font-bold text-roxo underline">
            Refazer tudo do zero (gera de novo todas as partes)
          </button>
        )}
      </div>
      <div className="space-y-2">
        {itens.map((item) => (
          <div key={item.parteId} className="rounded-card bg-white p-3 shadow-card">
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold leading-snug text-tinta">{item.titulo}</span>
                <span className="block text-xs font-semibold text-suave">
                  {item.estado === 'pronto' && 'Pronto para revisar'}
                  {item.estado === 'gerando' && 'Pesquisando e gerando…'}
                  {item.estado === 'pendente' && 'Aguardando'}
                  {item.estado === 'erro' && (item.erro ?? 'Erro ao gerar — toque em continuar para tentar de novo.')}
                </span>
              </span>
              {item.estado === 'gerando' && <Loader2 size={20} className="girando shrink-0 text-roxo" />}
              {item.estado === 'pronto' && (
                <button
                  onClick={() => aoRevisar(item)}
                  className="flex shrink-0 items-center gap-1 rounded-full bg-roxo-soft px-3 py-1.5 text-sm font-extrabold text-roxo"
                >
                  Revisar <ChevronRight size={15} />
                </button>
              )}
              {item.estado === 'erro' && <TriangleAlert size={20} className="shrink-0 text-red-600" />}
            </div>
          </div>
        ))}
        {itens.length === 0 && (
          <p className="rounded-card bg-white p-4 text-sm text-suave shadow-card">
            Nada preparado ainda para esta semana. Toque em “Preparar tudo agora”.
          </p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ajustes extras v1.1.0: lembretes (7), estilo (6), backup (8), cache (10)
// ---------------------------------------------------------------------------
const NOMES_DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

function AjustesExtras({
  salvos,
  semana,
  estilo,
  aoImportar,
  aoAvisar,
}: {
  salvos: Salvo[];
  semana: SemanaDados;
  estilo: ReturnType<typeof analisarEstilo>;
  aoImportar: (salvos: Salvo[], chaves?: Chaves) => void;
  aoAvisar: (msg: string) => void;
}) {
  const [lembretes, setLembretes] = useState<ConfigLembretes>(() => lerLembretes());
  const [stats, setStats] = useState(() => estatisticasCache());
  const entradaBackup = useRef<HTMLInputElement>(null);

  const partesFaltando = () => {
    const preparados = new Set(salvos.filter(s=>s.semanaChave===semana.chave).map((s) => s.parteId).filter(Boolean));
    return [...semana.meioSemana, ...semana.fimSemana].filter(
      (p) => p.comentavel && !preparados.has(p.id),
    ).length;
  };

  const aplicarLembretes = async (config: ConfigLembretes) => {
    setLembretes(config);
    gravarLembretes(config);
    try {
      if (config.ativo) {
        const concedida = await pedirPermissaoNotificacoes();
        if (!concedida) {
          aoAvisar('Sem permissão de notificações o lembrete não aparece. Libere nas configurações do Android e tente de novo.');
          return;
        }
      }
      const faltam = partesFaltando();
      await agendarLembretes({
        ativo: config.ativo,
        dias: config.dias,
        hora: config.hora,
        minuto: config.minuto,
        titulo: 'Hora de preparar a reunião',
        texto:
          faltam > 0
            ? `Faltam ${faltam} parte(s) para preparar da semana de ${semana.periodo}. Abra o Comenta Aí e prepare com calma.`
            : `Semana de ${semana.periodo} já preparada. Que tal revisar seus comentários?`,
      });
      aoAvisar(config.ativo ? 'Lembretes ligados neste aparelho.' : 'Lembretes desligados.');
    } catch (e) {
      aoAvisar(e instanceof Error ? e.message : 'Não consegui agendar os lembretes neste aparelho.');
    }
  };

  const exportar = async () => {
    try {
      const json = exportarBackup(
        salvos,
        { lembretes: lerLembretes(), prefs: lerPrefs(), semanaChave: semana.chave },
        false,
      );
      await compartilharArquivo({ nome: 'comenta-ai-backup.json', conteudo: json, tipo: 'application/json' });
      aoAvisar('Backup exportado sem chaves de API. Guarde o arquivo em lugar seguro.');
    } catch (e) {
      aoAvisar(e instanceof Error ? e.message : 'Não consegui exportar agora.');
    }
  };

  const importar = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    try {
      const dados = importarBackup(await arquivo.text());
      const ok = window.confirm(
        `Importar ${dados.salvos.length} comentário(s) deste backup? Isso substitui os comentários salvos atuais deste aparelho.`,
      );
      if (!ok) return;
      restaurarBackupDados(dados);
      if(dados.extras.lembretes){const l=dados.extras.lembretes as ConfigLembretes;if(Array.isArray(l.dias)&&typeof l.ativo==="boolean"&&Number.isInteger(l.hora)&&Number.isInteger(l.minuto))gravarLembretes(l);}
      if(dados.extras.prefs){const p=dados.extras.prefs as ReturnType<typeof lerPrefs>;if(Number.isFinite(p.fonteReuniao)&&Number.isFinite(p.fonteEstudo))gravarPrefs(p);}
      setLembretes(lerLembretes());
      aoImportar(dados.salvos, dados.chaves);
      aoAvisar('Backup importado. Seus comentários voltaram para este aparelho.');
    } catch (e) {
      aoAvisar(e instanceof Error ? e.message : 'Arquivo de backup inválido.');
    }
  };

  const exportarSemanaTexto = async () => {
    const ordem = [...semana.meioSemana, ...semana.fimSemana];
    const itens = ordem
      .filter((p) => p.comentavel)
      .map((p) => {
        const salvo = salvos.find((s) => s.parteId === p.id && s.semanaChave===semana.chave);
        return { parte: `${p.numero ? `${p.numero}. ` : ''}${p.titulo}`, texto: salvo?.resultado.versoes.profunda ?? '(ainda não preparado)' };
      });
    try {
      await compartilharArquivo({ nome: 'comenta-ai-semana.txt', conteudo: textoSemana(semana.periodo, itens), tipo: 'text/plain' });
    } catch {
      await compartilharTexto(`Comentários da semana — ${semana.periodo}`, textoSemana(semana.periodo, itens));
    }
  };

  return (
    <div className="mt-6 space-y-4">
      <div className="rounded-card bg-white p-4 shadow-card">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-extrabold text-tinta">
          <Bell size={17} className="text-roxo" /> Lembretes de preparação
        </h3>
        <p className="mb-3 text-xs leading-relaxed text-suave">
          Aviso neste aparelho nos dias e horário que você escolher, dizendo quantas partes
          faltam preparar. A permissão de notificações só é pedida ao ligar.
        </p>
        <button
          onClick={() => void aplicarLembretes({ ...lembretes, ativo: !lembretes.ativo })}
          className={`mb-3 flex w-full items-center justify-center gap-2 rounded-card px-4 py-3 font-extrabold ${
            lembretes.ativo ? 'bg-green-50 text-ok' : 'bg-roxo text-white'
          }`}
        >
          <Bell size={17} /> {lembretes.ativo ? 'Lembretes ligados — tocar para desligar' : 'Ligar lembretes'}
        </button>
        <div className="mb-3 grid grid-cols-7 gap-1">
          {NOMES_DIAS.map((nome, i) => {
            const dia = i + 1;
            const ativo = lembretes.dias.includes(dia);
            return (
              <button
                key={nome}
                onClick={() => {
                  const dias = ativo ? lembretes.dias.filter((d) => d !== dia) : [...lembretes.dias, dia].sort();
                  const config = { ...lembretes, dias };
                  setLembretes(config);
                  gravarLembretes(config);
                  if (config.ativo) void aplicarLembretes(config);
                }}
                className={`rounded-lg py-2 text-xs font-extrabold ${ativo ? 'bg-roxo text-white' : 'bg-roxo-soft text-roxo'}`}
              >
                {nome}
              </button>
            );
          })}
        </div>
        <label className="mb-1 block text-sm font-bold text-tinta">Horário do lembrete</label>
        <input
          type="time"
          value={`${String(lembretes.hora).padStart(2, '0')}:${String(lembretes.minuto).padStart(2, '0')}`}
          onChange={(e) => {
            const [h, m] = e.target.value.split(':').map(Number);
            if (Number.isFinite(h) && Number.isFinite(m)) {
              const config = { ...lembretes, hora: h, minuto: m };
              setLembretes(config);
              gravarLembretes(config);
              if (config.ativo) void aplicarLembretes(config);
            }
          }}
          className="w-full rounded-card border border-linha bg-white p-3 text-[15px] shadow-card"
        />
      </div>

      <div className="rounded-card bg-white p-4 shadow-card">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-extrabold text-tinta">
          <Sparkles size={17} className="text-roxo" /> Seu estilo de comentar
        </h3>
        <p className="mb-2 text-xs leading-relaxed text-suave">
          O app aprende só neste aparelho com os comentários que você salva e marca “já comentei”,
          para gerar cada vez mais no seu jeito — sem copiar suas frases.
        </p>
        <ul className="mb-3 list-disc space-y-1 pl-5 text-sm leading-snug text-tinta">
          {estilo.resumo.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
        <button
          onClick={() => {
            gravarApagarAprendizado();
            aoAvisar('Aprendizado apagado. O app volta a aprender dos próximos comentários salvos.');
          }}
          className="flex w-full items-center justify-center gap-2 rounded-card border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-extrabold text-red-700"
        >
          <Eraser size={16} /> Apagar aprendizado
        </button>
      </div>

      <div className="rounded-card bg-white p-4 shadow-card">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-extrabold text-tinta">
          <Download size={17} className="text-roxo" /> Backup e exportar
        </h3>
        <p className="mb-3 text-xs leading-relaxed text-suave">
          Guarde seus comentários, histórico e ajustes num arquivo para não perder nada se trocar
          de celular. As chaves nunca vão no arquivo; trechos de publicações e áudio não são exportados.
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => void exportar()}
            className="flex items-center justify-center gap-1.5 rounded-card bg-roxo px-3 py-3 text-sm font-extrabold text-white"
          >
            <Download size={16} /> Exportar backup
          </button>
          <button
            onClick={() => entradaBackup.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-card border border-roxo bg-white px-3 py-3 text-sm font-extrabold text-roxo"
          >
            <Upload size={16} /> Importar backup
          </button>
        </div>
        <input
          ref={entradaBackup}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => void importar(e.target.files?.[0])}
        />
        <button
          onClick={() => void exportarSemanaTexto()}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-card bg-roxo-soft px-4 py-2.5 text-sm font-extrabold text-roxo"
        >
          <BookOpen size={16} /> Exportar comentários da semana em texto
        </button>
      </div>

      <div className="rounded-card bg-white p-4 shadow-card">
        <h3 className="mb-1 flex items-center gap-2 text-sm font-extrabold text-tinta">
          <RefreshCw size={17} className="text-roxo" /> Cache para gerar mais rápido
        </h3>
        <p className="mb-3 text-xs leading-relaxed text-suave">
          Pesquisas oficiais e resultados iguais ficam guardados neste aparelho e são
          reaproveitados na hora. Agora: {stats.itens} item(ns), cerca de{' '}
          {Math.max(1, Math.round(stats.bytesAprox / 1024))} KB.
        </p>
        <button
          onClick={() => {
            const removidos = limparCache();
            setStats(estatisticasCache());
            aoAvisar(`Cache limpo (${removidos} item(ns)). As próximas gerações pesquisam de novo.`);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-card border border-roxo bg-white px-4 py-2.5 text-sm font-extrabold text-roxo"
        >
          <Eraser size={16} /> Limpar cache
        </button>
      </div>
    </div>
  );
}
