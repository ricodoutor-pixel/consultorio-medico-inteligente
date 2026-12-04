import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { SEO } from "@/components/SEO";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Calendar, Loader2, User } from "lucide-react";
import { motion } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { isBlogGovernanceSchemaMissing } from "@/lib/blog-governance-schema";

interface BlogPostSummary {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  author: string;
  created_at: string | null;
  category: string;
  image_url: string | null;
  reviewer_name: string | null;
  reviewer_crm: string | null;
}

const Blog = () => {
  const [posts, setPosts] = useState<BlogPostSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const fetchPosts = async () => {
      const { data, error: queryError } = await supabase
        .from("blog_posts")
        .select("id, title, slug, excerpt, author, created_at, category, image_url, reviewer_name, reviewer_crm")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(100);

      if (!active) return;
      if (queryError && isBlogGovernanceSchemaMissing(queryError)) {
        console.warn("[blog] governance columns unavailable; loading published posts with the legacy schema.");
        const fallback = await supabase
          .from("blog_posts")
          .select("id, title, slug, excerpt, author, created_at, category, image_url")
          .eq("is_published", true)
          .order("created_at", { ascending: false })
          .limit(100);
        if (!active) return;
        if (fallback.error) setError(true);
        else {
          setPosts((fallback.data ?? []).map((post) => ({
            ...post,
            reviewer_name: null,
            reviewer_crm: null,
          })));
        }
      } else if (queryError) setError(true);
      else setPosts(data ?? []);
      setLoading(false);
    };

    void fetchPosts();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-dvh bg-background">
      <SEO
        title="Blog informativo | Planta y Raiz"
        description="Artigos informativos publicados pela Planta y Raiz, com fontes e dados de revisão técnica apresentados quando registrados."
        url="https://plantayraiz.com.br/blog"
      />
      <Navbar />
      <main className="container mx-auto px-4 pt-32 pb-20">
        <header className="max-w-4xl mx-auto text-center mb-16">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <Badge className="mb-4 bg-primary/10 text-primary border-primary/20">BIBLIOTECA DE CONHECIMENTO</Badge>
            <h1 className="text-4xl md:text-6xl font-display font-black text-foreground mb-6">
              Educação que <span className="text-gradient-green">Liberta</span>
            </h1>
            <p className="text-muted-foreground text-lg">
              Conteúdo informativo com fontes e informações de revisão técnica apresentadas em cada artigo quando registradas.
            </p>
          </motion.div>
        </header>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-primary" aria-label="Carregando artigos" />
          </div>
        ) : error ? (
          <p role="alert" className="py-12 text-center text-muted-foreground">
            Não foi possível carregar os artigos agora. Tente novamente mais tarde.
          </p>
        ) : posts.length === 0 ? (
          <p className="py-12 text-center text-muted-foreground">Não há artigos publicados no momento.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16">
            {posts.map((post, index) => (
              <motion.div
                key={post.id}
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.1 }}
              >
                <Card className="border-border hover:border-primary/30 transition-all group overflow-hidden h-full flex flex-col">
                  <Link to={`/blog/${post.slug}`} aria-label={`Ler ${post.title}`}>
                    <div className="aspect-video overflow-hidden relative">
                      {post.image_url && (
                        <img
                          src={post.image_url}
                          alt=""
                          loading="lazy"
                          className="object-cover w-full h-full group-hover:scale-105 transition-transform duration-500"
                        />
                      )}
                      <Badge className="absolute top-4 left-4 bg-background/80 backdrop-blur text-foreground border-border">
                        {post.category}
                      </Badge>
                    </div>
                  </Link>
                  <CardHeader className="p-6 pb-2">
                    <div className="flex flex-wrap items-center gap-4 text-[10px] text-muted-foreground font-bold uppercase mb-3">
                      {post.created_at && (
                        <span className="flex items-center gap-1">
                          <Calendar size={12} /> {new Date(post.created_at).toLocaleDateString("pt-BR")}
                        </span>
                      )}
                      <span className="flex items-center gap-1"><User size={12} /> {post.author}</span>
                    </div>
                    <CardTitle className="text-xl font-black group-hover:text-primary transition-colors leading-tight">
                      {post.title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-6 pt-0 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-sm text-muted-foreground mb-4 line-clamp-3">{post.excerpt}</p>
                      {post.reviewer_name && post.reviewer_crm && (
                        <p className="text-xs text-muted-foreground mb-4">
                          Revisão técnica: {post.reviewer_name} · {post.reviewer_crm}
                        </p>
                      )}
                    </div>
                    <Button asChild variant="ghost" className="p-0 h-auto hover:bg-transparent text-primary font-black self-start">
                      <Link to={`/blog/${post.slug}`}>Ler artigo</Link>
                    </Button>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
};

export default Blog;
