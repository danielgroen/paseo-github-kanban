import { openExternalUrl, useRpc } from "@getpaseo/plugin/client";
import { TextInput, useToast } from "@getpaseo/plugin/client/react-native";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { addCommentRpc, listCommentsRpc } from "../shared/board";
import { type Comment, visibleText } from "../shared/comments";
import { timeAgo } from "../shared/time";
import { Button, errorMessage, inputStyle, type Theme } from "./controls";
import { useUnsent } from "./start-agent";
import type { BoardCard } from "./use-boards";

// What people wrote below the issue on GitHub. Writing one has its own button and field, so
// that a message for the agent never ends up there by mistake.
export function Comments({ theme, card }: { theme: Theme; card: BoardCard }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const listComments = useRpc(listCommentsRpc);
  const addComment = useRpc(addCommentRpc);
  const issue = { repo: card.repo.nameWithOwner, number: card.number };
  const query = useQuery({ queryKey: ["comments", card.key], queryFn: () => listComments(issue), refetchInterval: 60_000 });
  const [text, setText] = useUnsent(`comment ${card.key}`);
  const [writing, setWriting] = useState(text !== "");
  const add = useMutation({
    mutationFn: () => addComment({ ...issue, body: text.trim() }),
    onSuccess: async () => {
      setText("");
      setWriting(false);
      await queryClient.invalidateQueries({ queryKey: ["comments", card.key] });
    },
    onError: (error) => toast.error(`Couldn't add the comment: ${errorMessage(error)}`),
  });
  const comments = query.data?.comments ?? [];
  return (
    <View accessibilityLabel="Comments on GitHub" style={{ gap: 12, paddingTop: 16, borderTopWidth: 1, borderTopColor: theme.colors.border }}>
      <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>
        Comments on GitHub {comments.length > 0 ? <Text style={{ color: theme.colors.foregroundMuted, fontWeight: "400" }}>{comments.length}</Text> : null}
      </Text>
      {query.isError && !query.data ? <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>Couldn't load the comments: {errorMessage(query.error)}</Text> : null}
      {comments.map((comment) => (
        <CommentCard key={comment.id} theme={theme} comment={comment} />
      ))}
      {writing ? (
        <View style={{ gap: 8 }}>
          <TextInput
            accessibilityLabel="Your comment"
            value={text}
            onChangeText={setText}
            editable={!add.isPending}
            multiline
            autoFocus={text === ""}
            placeholder="Everyone who can see the issue on GitHub reads this"
            placeholderTextColor={theme.colors.foregroundMuted}
            style={{ ...inputStyle(theme, true), minHeight: 90, lineHeight: 21 }}
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button theme={theme} label={add.isPending ? "Posting…" : "Post on GitHub"} icon="Check" primary disabled={add.isPending || !text.trim()} onPress={() => add.mutate()} />
            <Button
              theme={theme}
              label="Cancel"
              accessibilityLabel="Cancel the comment"
              disabled={add.isPending}
              onPress={() => {
                setText("");
                setWriting(false);
              }}
            />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: "row" }}>
          <Button theme={theme} label="Add a comment" icon="MessageSquare" onPress={() => setWriting(true)} />
        </View>
      )}
    </View>
  );
}

function CommentCard({ theme, comment }: { theme: Theme; comment: Comment }) {
  const age = timeAgo(comment.createdAt);
  return (
    <View accessibilityLabel={`Comment by ${comment.author}`} style={{ gap: 6, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface1 }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Open the comment by ${comment.author} on GitHub`}
        hitSlop={8}
        onPress={() => void openExternalUrl(comment.url)}
        style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}
      >
        <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>@{comment.author}</Text>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{age}</Text>
        {comment.trusted ? null : <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>No access to this project, so agents don't see it</Text>}
      </Pressable>
      <Markdown>{visibleText(comment.body)}</Markdown>
    </View>
  );
}
