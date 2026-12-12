package s3connector

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"strings"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectors/s3/searchcursor"
)

// Length framing keeps different sequences of arbitrary keys distinct.
func consumedKeys(objects []s3Object) string {
	hash := sha256.New()
	for _, object := range objects {
		fmt.Fprintf(hash, "%d:%s", len(object.Key), object.Key)
	}
	return base64.RawURLEncoding.EncodeToString(hash.Sum(nil))
}

func executeSearchObjects(ctx context.Context, client *s3Client, prefix string, search string, cursor string, limit int) (connectors.ActionResult, error) {
	position, err := searchcursor.Decode(cursor, prefix, search, maxS3ListLimit)
	if err != nil {
		return connectors.ActionResult{}, err
	}
	objects := make([]map[string]any, 0, limit)
	scanned := 0
	pageToken := position.PageToken
	offset := position.Offset
	seen := make(map[string]struct{})

	for page := 0; page < maxS3SearchPages; page++ {
		result, err := client.ListObjects(ctx, prefix, pageToken, maxS3ListLimit, false)
		if err != nil {
			return connectors.ActionResult{}, err
		}
		if result.IsTruncated {
			if err := requireListingProgress(pageToken, result.NextContinuationToken, result.NextContinuationToken == "", seen); err != nil {
				return connectors.ActionResult{}, err
			}
		}
		if offset > len(result.Contents) || (offset > 0 && consumedKeys(result.Contents[:offset]) != position.Consumed) {
			return connectors.ActionResult{}, fmt.Errorf("S3 search results changed or cursor expired; restart the search")
		}
		for index := offset; index < len(result.Contents); index++ {
			object := result.Contents[index]
			scanned++
			if !strings.Contains(strings.ToLower(object.Key), search) {
				continue
			}
			objects = append(objects, s3ObjectSummary(object))
			if len(objects) == limit {
				nextCursor, hasMore, err := nextS3SearchCursor(prefix, search, pageToken, index+1, result)
				if err != nil {
					return connectors.ActionResult{}, err
				}
				return s3ListResult(client.bucket, prefix, search, nil, objects, hasMore, nextCursor, scanned, false, limit), nil
			}
		}
		if !result.IsTruncated {
			return s3ListResult(client.bucket, prefix, search, nil, objects, false, "", scanned, false, limit), nil
		}
		pageToken = result.NextContinuationToken
		offset = 0
	}

	nextCursor, err := searchcursor.Encode(searchcursor.Position{Prefix: prefix, Search: search, PageToken: pageToken})
	if err != nil {
		return connectors.ActionResult{}, err
	}
	return s3ListResult(client.bucket, prefix, search, nil, objects, true, nextCursor, scanned, true, limit), nil
}

func nextS3SearchCursor(prefix string, search string, pageToken string, nextOffset int, result s3ListBucketResult) (string, bool, error) {
	position := searchcursor.Position{Prefix: prefix, Search: search}
	if nextOffset < len(result.Contents) {
		position.PageToken = pageToken
		position.Offset = nextOffset
		position.Consumed = consumedKeys(result.Contents[:nextOffset])
	} else if result.IsTruncated {
		position.PageToken = result.NextContinuationToken
	} else {
		return "", false, nil
	}
	cursor, err := searchcursor.Encode(position)
	if err != nil {
		return "", false, err
	}
	return cursor, true, nil
}
