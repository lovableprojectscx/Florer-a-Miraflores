import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { safeJsonLd } from "@/lib/utils";

interface StaticFaq {
  id: string;
  pregunta: string;
  respuesta: string;
}

const FAQS_PREDETERMINADAS: StaticFaq[] = [
  {
    id: "1",
    pregunta: "¿Realizan envíos de flores el mismo día en Lima?",
    respuesta:
      "Sí. Ofrecemos servicio de entrega el mismo día en Miraflores, San Isidro, Surco, Barranco y Lince. Para garantizar la máxima frescura de nuestras flores y asegurar el despacho oportuno, le sugerimos completar su pedido antes de las 5:00 p.m.",
  },
  {
    id: "2",
    pregunta: "¿Cuál es el costo y cobertura del delivery?",
    respuesta:
      "El costo del delivery varía según el distrito de destino en nuestra zona de cobertura (Miraflores, San Isidro, Surco, Barranco y Lince). El monto exacto se calcula automáticamente al seleccionar su distrito durante el proceso de compra (checkout). Cada uno de nuestros arreglos es trasladado en vehículos especialmente acondicionados para preservar su frescura e integridad estructural en todo momento.",
  },
  {
    id: "3",
    pregunta: "¿Cómo puedo asegurar la máxima duración de mis flores?",
    respuesta:
      "Cada uno de nuestros arreglos incluye una selecta guía de cuidado. Le aconsejamos colocar las flores en un jarrón con agua limpia y fresca, recortar los tallos 1 cm en diagonal cada dos días y mantener el diseño en un ambiente fresco, alejado de corrientes de aire directas y de la exposición directa al sol.",
  },
  {
    id: "4",
    pregunta: "¿Los arreglos entregados son idénticos a los mostrados en las fotografías?",
    respuesta:
      "Nuestras creaciones se elaboran con flores frescas seleccionadas rigurosamente cada mañana. Al tratarse de elementos naturales, pueden presentar sutiles variaciones en el tono o grado de apertura. No obstante, le garantizamos que el estilo conceptual, el volumen y la sofisticación del diseño final serán equivalentes o superiores a lo ilustrado.",
  },
  {
    id: "5",
    pregunta: "¿Qué métodos de pago tienen disponibles?",
    respuesta:
      "Aceptamos todas las tarjetas de crédito y débito (Visa, Mastercard, American Express y Diners Club) procesadas a través de la pasarela ultra segura de IZIPay. También puede realizar su pago de manera rápida mediante Yape, Plin o mediante transferencia bancaria directa a nuestras cuentas del BCP o BBVA.",
  },
  {
    id: "6",
    pregunta: "¿Es posible personalizar un diseño o añadir una dedicatoria especial?",
    respuesta:
      "Por supuesto. Todos nuestros arreglos florales y cajas de regalo incluyen de cortesía una fina tarjeta de dedicatoria impresa en papel texturado de alto gramaje. Si desea un diseño exclusivo a medida o flores muy específicas, nuestro equipo de floristas en el atelier estará encantado de asesorarle de manera personalizada a través de WhatsApp.",
  },
];

export function Faq() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS_PREDETERMINADAS.map((item) => ({
      "@type": "Question",
      name: item.pregunta,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.respuesta,
      },
    })),
  };

  return (
    <section id="faq" className="px-5 md:px-12 lg:px-16 py-16 md:py-24 bg-[#FAF8F5]/50">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(faqSchema) }}
      />
      <div className="max-w-[1536px] mx-auto">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-16 items-start">
          <div className="lg:col-span-5">
            <p className="font-body text-[11px] md:text-xs tracking-[0.2em] uppercase text-[#5C4D42] mb-2.5 font-medium">
              — Resolvemos tus dudas
            </p>
            <h2 className="font-display text-[#2C2420] text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-normal leading-[1.1]">
              Preguntas frecuentes.
            </h2>
            <p className="mt-4 md:mt-6 font-body font-light text-[#2C2420]/75 max-w-md text-sm sm:text-base leading-relaxed">
              Descubra todo lo que necesita saber para asegurar una experiencia de compra impecable
              en nuestra boutique floral. Si requiere asistencia inmediata, nuestro equipo está
              siempre disponible por WhatsApp.
            </p>
          </div>

          <div className="lg:col-span-7">
            <Accordion type="single" collapsible className="w-full space-y-1">
              {FAQS_PREDETERMINADAS.map((item, i) => (
                <AccordionItem
                  key={item.id}
                  value={`item-${i}`}
                  className="border-b border-[#E8DDD0]/80 py-1"
                >
                  <AccordionTrigger className="text-left font-display text-base sm:text-lg md:text-xl font-normal text-[#2C2420] hover:text-[#8A7A6E] hover:no-underline py-4 md:py-5 transition-colors">
                    {item.pregunta}
                  </AccordionTrigger>
                  <AccordionContent className="font-body font-light text-[#2C2420]/75 text-sm sm:text-base pb-5 leading-relaxed">
                    {item.respuesta}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </div>
      </div>
    </section>
  );
}
