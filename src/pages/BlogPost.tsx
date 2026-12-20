import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { isBlogGovernanceSchemaMissing } from "@/lib/blog-governance-schema";

interface PublishedBlogPost {
  title: string;
  slug: string;
  excerpt: string | null;
  author: string;
  content: string;
  created_at: string | null;
  image_url: string | null;
  reviewer_name: string | null;
  reviewer_crm: string | null;
  reviewed_at: string | null;
  sources: string[];
}

const SITE = "https://plantayraiz.com.br";

const BlogPost = () => {
  const { slug = "" } = useParams();
  const [post, setPost] = useState<PublishedBlogPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    setPost(null);
    setLoadError(false);
    setLoading(true);
    const fetchPost = async () => {
      const { data, error } = await supabase
        .from("blog_posts")
        .select("title, slug, excerpt, author, content, created_at, image_url, reviewer_name, reviewer_crm, reviewed_at, sources")
        .eq("slug", slug)
        .eq("is_published", true)
        .maybeSingle();

      if (!active) return;
      if (error && isBlogGovernanceSchemaMissing(error)) {
        console.warn("[blog-post] governance columns unavailable; loading the published article with the legacy schema.");
        const fallback = await supabase
          .from("blog_posts")
          .select("title, slug, excerpt, author, content, created_at, image_url")
          .eq("slug", slug)
          .eq("is_published", true)
          .maybeSingle();
        if (!active) return;
        if (fallback.error) setLoadError(true);
        else {
          setPost(fallback.data ? {
            ...fallback.data,
            reviewer_name: null,
            reviewer_crm: null,
            reviewed_at: null,
            sources: [],
          } : null);
        }
      } else if (error) setLoadError(true);
      else setPost(data);
      setLoading(false);
    };

    if (!/^[a-z0-9-]+$/.test(slug)) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    void fetchPost();
    return () => {
      active = false;
    };
  }, [slug]);

  const title = post ? `${post.title} | Blog Planta y Raiz` : "Artigo | Blog Planta y Raiz";
  const description = post?.excerpt?.trim() || post?.title || "Artigos informativos da Planta y Raiz.";
  const canonical = `${SITE}/blog/${encodeURIComponent(slug)}`;

  return (
    <div className="min-h-dvh bg-background">
      <SEO
        title={title}
        description={description}
        image={post?.image_url || undefined}
        url={canonical}
        type="article"
      />
      <Navbar />
      <main className="container mx-auto max-w-4xl px-4 pt-32 pb-20">
        <nav aria-label="Breadcrumb" className="mb-8 text-sm text-muted-foreground">
          <Link to="/">Início</Link> / <Link to="/blog">Blog</Link>
          {post && <> / <span aria-current="page">{post.title}</span></>}
        </nav>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-primary" aria-label="Carregando artigo" />
          </div>
        ) : loadError ? (
          <section role="alert" className="py-12 text-center">
            <h1 className="text-3xl font-bold mb-4">Artigo temporariamente indisponível</h1>
            <p className="text-muted-foreground mb-6">Não foi possível carregar o conteúdo. Tente novamente mais tarde.</p>
            <Button asChild variant="outline"><Link to="/blog">Voltar ao blog</Link></Button>
          </section>
        ) : !post ? (
          <section className="py-12 text-center">
            <h1 className="text-3xl font-bold mb-4">Artigo não encontrado</h1>
            <p className="text-muted-foreground mb-6">Este artigo não está publicado ou não existe.</p>
            <Button asChild variant="outline"><Link to="/blog">Ver artigos publicados</Link></Button>
          </section>
        ) : (
          <article>
            <header className="mb-10">
              <p className="mb-3 text-sm text-primary">{post.created_at ? new Date(post.created_at).toLocaleDateString("pt-BR") : ""}</p>
              <h1 className="text-4xl md:text-5xl font-display font-black leading-tight mb-5">{post.title}</h1>
              {post.excerpt && <p className="text-xl text-muted-foreground mb-5">{post.excerpt}</p>}
              <p className="text-sm text-muted-foreground">Publicado por {post.author}</p>
              {post.reviewer_name && post.reviewer_crm && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Revisão técnica: {post.reviewer_name} · {post.reviewer_crm}
                  {post.reviewed_at && ` · ${new Date(post.reviewed_at).toLocaleDateString("pt-BR")}`}
                </p>
              )}
              {post.image_url && (
                <img src={post.image_url} alt="" className="mt-8 w-full max-h-[28rem] rounded-2xl object-cover" />
              )}
            </header>

            <div className="prose prose-invert max-w-none prose-headings:font-bold prose-a:text-primary">
              <ReactMarkdown>{post.content}</ReactMarkdown>
            </div>

            {post.sources.length > 0 && (
              <section className="mt-12 border-t border-border pt-8" aria-labelledby="article-sources">
                <h2 id="article-sources" className="text-xl font-bold mb-4">Fontes e referências</h2>
                <ol className="list-decimal pl-6 space-y-2 text-sm text-muted-foreground">
                  {post.sources.map((source, index) => {
                    let href: string | null = null;
                    try {
                      const parsed = new URL(source);
                      if (parsed.protocol === "https:" || parsed.protocol === "http:") href = parsed.href;
                    } catch {
                      href = null;
                    }
                    return (
                      <li key={`${index}-${source}`}>
                        {href ? <a href={href} target="_blank" rel="noopener noreferrer">{source}</a> : source}
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}
            <aside className="mt-12 rounded-2xl border border-primary/20 bg-primary/5 p-6">
              <h2 className="text-xl font-bold mb-2">Guia prático da ANVISA</h2>
              <p className="text-sm text-muted-foreground mb-4">
                Receba conteúdo educativo sobre os caminhos legais e a organização documental para um tratamento medicinal.
              </p>
              <Button asChild>
                <Link to="/ebook">Baixar guia gratuito</Link>
              </Button>
            </aside>
          </article>
        )}
      </main>
      <Footer />
    </div>
  );
};

export default BlogPost;
